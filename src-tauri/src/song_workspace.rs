use std::{
    fs,
    io::{self, Write},
    path::{Component, Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

use crate::{note_file_id, SelectedFile};

const NOTE: &str = "00_Project Info/Lyrics.md";
const META: &str = ".phantompad-song.json";
static WRITE: Mutex<()> = Mutex::new(());

#[derive(Clone, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SongWorkspace {
    version: u32,
    id: String,
    #[serde(default)]
    revision: u64,
    #[serde(default)]
    sets: Vec<LinkedSet>,
    #[serde(default)]
    entries: Vec<MixEntry>,
    #[serde(default)]
    checkpoints: Vec<Checkpoint>,
    #[serde(default, skip_deserializing)]
    title: String,
}

#[derive(Clone, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct LinkedSet {
    id: String,
    label: String,
    role: SetRole,
    path: PathBuf,
    #[serde(default)]
    checkpoint_id: Option<String>,
}

#[derive(Clone, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "lowercase")]
enum SetRole {
    Beat,
    Vocals,
    Mix,
}

#[derive(Clone, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct MixEntry {
    id: String,
    text: String,
    task: bool,
    done: bool,
    set_id: Option<String>,
    section: Option<String>,
    bar: Option<u32>,
}

#[derive(Clone, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Checkpoint {
    id: String,
    name: String,
    lyrics: String,
    saved_at: u64,
    recovery: bool,
    set_id: Option<String>,
    entries: Option<Vec<MixEntry>>,
}

fn song_root(note: &Path) -> Option<&Path> {
    if !note.ends_with(NOTE) {
        return None;
    }
    note.parent()?.parent()
}

fn relative_file(root: &Path, relative: &Path, extension: &str) -> Result<PathBuf, String> {
    if !relative
        .components()
        .all(|part| matches!(part, Component::Normal(_)))
        || !relative
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case(extension))
    {
        return Err("Choose a file inside this song project.".into());
    }
    let resolved = root
        .join(relative)
        .canonicalize()
        .map_err(|_| "The linked file was not found. Choose it again.")?;
    if !resolved.starts_with(root)
        || !resolved.is_file()
        || !resolved
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case(extension))
    {
        return Err("Choose a file inside this song project.".into());
    }
    Ok(resolved)
}

pub fn load(note: &Path) -> Result<Option<SongWorkspace>, String> {
    let Some(root) = song_root(note) else {
        return Ok(None);
    };
    let marker = root.join("00_Project Info").join(META);
    let Some(marker_type) = fs::symlink_metadata(&marker)
        .map(|data| data.file_type())
        .map(Some)
        .or_else(|error| {
            if error.kind() == io::ErrorKind::NotFound {
                Ok(None)
            } else {
                Err(error)
            }
        })
        .map_err(|error| error.to_string())?
    else {
        return Ok(None);
    };
    if !marker_type.is_file() {
        return Err("The song metadata must be a local file inside the project.".into());
    }
    let content = fs::read_to_string(marker).map_err(|error| error.to_string())?;
    let mut workspace: SongWorkspace = serde_json::from_str(&content)
        .map_err(|error| format!("Could not read the song metadata: {error}"))?;
    if workspace.version != 1
        || workspace.id.is_empty()
        || !workspace
            .id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
    {
        return Err("Unsupported or invalid song metadata.".into());
    }
    let name = root
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or_default();
    let suffix = name.split_once('_').filter(|(id, _)| *id == workspace.id);
    workspace.title = match suffix {
        Some((_, title)) if title != workspace.id => title.to_string(),
        _ => String::new(),
    };
    Ok(Some(workspace))
}

fn selected_song(selected: &SelectedFile) -> Result<(PathBuf, SongWorkspace), String> {
    let note = selected
        .0
        .lock()
        .map_err(|error| error.to_string())?
        .clone()
        .ok_or("Open a linked song first.")?;
    let canonical = note
        .canonicalize()
        .map_err(|_| "Reopen the moved song before editing.")?;
    if canonical != note {
        return Err("Reopen the moved song before editing.".into());
    }
    let workspace = load(&note)?.ok_or("Open a linked song first.")?;
    Ok((note, workspace))
}

#[tauri::command]
pub async fn save_song_workspace(
    selected: State<'_, SelectedFile>,
    mut workspace: SongWorkspace,
) -> Result<SongWorkspace, String> {
    let _write = WRITE.lock().map_err(|error| error.to_string())?;
    let (note, previous) = selected_song(&selected)?;
    if previous.id != workspace.id
        || previous.version != workspace.version
        || previous.revision != workspace.revision
    {
        return Err("The song changed on disk. Reopen it before saving again.".into());
    }
    workspace.revision = previous
        .revision
        .checked_add(1)
        .ok_or("The song metadata revision cannot be advanced.")?;
    workspace.title = previous.title;
    let path = note.with_file_name(META);
    let temporary = tempfile::NamedTempFile::new_in(path.parent().unwrap())
        .map_err(|error| error.to_string())?;
    let mut output = temporary.as_file();
    serde_json::to_writer_pretty(&mut output, &workspace).map_err(|error| error.to_string())?;
    output
        .write_all(b"\n")
        .and_then(|()| output.sync_all())
        .map_err(|error| error.to_string())?;
    temporary.persist(path).map_err(|error| error.to_string())?;
    Ok(workspace)
}

#[cfg(test)]
mod tests {
    use super::{load, relative_file, NOTE};
    use std::{fs, path::Path};

    #[test]
    fn a_song_loads_after_rename_and_launches_only_its_own_set() {
        let temporary = tempfile::tempdir().unwrap();
        let original = temporary.path().join("01_01");
        fs::create_dir_all(original.join("00_Project Info")).unwrap();
        fs::write(original.join(NOTE), "## Hook\nLive lyric").unwrap();
        fs::write(original.join("Beat.als"), "local set").unwrap();
        fs::write(temporary.path().join("Outside.als"), "outside set").unwrap();
        fs::write(
            original.join("00_Project Info/.phantompad-song.json"),
            r#"{"version":1,"id":"01","sets":[{"id":"beat","label":"Beat","role":"beat","path":"Beat.als"}]}"#,
        ).unwrap();
        let renamed = temporary.path().join("01_After Hours");
        fs::rename(&original, &renamed).unwrap();
        let renamed = renamed.canonicalize().unwrap();
        let workspace = load(&renamed.join(NOTE)).unwrap().unwrap();
        assert_eq!(
            (workspace.id.as_str(), workspace.title.as_str()),
            ("01", "After Hours")
        );
        assert_eq!(
            relative_file(&renamed, &workspace.sets[0].path, "als").unwrap(),
            renamed.join("Beat.als").canonicalize().unwrap()
        );
        assert!(relative_file(&renamed, Path::new("../Outside.als"), "als").is_err());
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(
                temporary.path().join("Outside.als"),
                renamed.join("Redirect.als"),
            )
            .unwrap();
            assert!(relative_file(&renamed, Path::new("Redirect.als"), "als").is_err());
        }
    }
}

#[tauri::command]
pub async fn open_song_set(
    app: AppHandle,
    selected: State<'_, SelectedFile>,
    id: String,
) -> Result<(), String> {
    let (note, workspace) = selected_song(&selected)?;
    let target = workspace
        .sets
        .iter()
        .find(|set| set.id == id)
        .ok_or("Link the set first.")?;
    let path = relative_file(song_root(&note).unwrap(), &target.path, "als")?;
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(|error| format!("Could not open Ableton Live: {error}"))
}

#[tauri::command]
pub async fn choose_song_set(
    window: WebviewWindow,
    selected: State<'_, SelectedFile>,
) -> Result<Option<PathBuf>, String> {
    let (note, _) = selected_song(&selected)?;
    let root = song_root(&note).unwrap();
    let Some(file) = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_directory(root)
        .add_filter("Ableton Live sets", &["als"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = file.into_path().map_err(|error| error.to_string())?;
    let relative = path
        .strip_prefix(root)
        .map_err(|_| "Choose a set inside the song project.")?;
    relative_file(root, relative, "als")?;
    Ok(Some(relative.to_owned()))
}

#[tauri::command]
pub async fn rename_song_workspace(
    selected: State<'_, SelectedFile>,
    title: String,
) -> Result<crate::Note, String> {
    let _write = WRITE.lock().map_err(|error| error.to_string())?;
    let (note, workspace) = selected_song(&selected)?;
    let title = title.trim();
    if title.is_empty()
        || title.starts_with('.')
        || title.chars().count() > 100
        || title.contains(['/', ':', '\\'])
        || title.chars().any(char::is_control)
    {
        return Err("Enter a title without slashes, colons, or control characters.".into());
    }
    let launcher = PathBuf::from(std::env::var_os("HOME").ok_or("Music Projects is unavailable.")?)
        .join(".local/bin/music-project");
    let run = |arguments: &[&str]| -> Result<String, String> {
        let result = std::process::Command::new(&launcher)
            .args(arguments)
            .output()
            .map_err(|error| format!("Could not run Music Projects: {error}"))?;
        if !result.status.success() {
            return Err(String::from_utf8_lossy(&result.stderr).trim().to_string());
        }
        String::from_utf8(result.stdout)
            .map(|text| text.trim().to_string())
            .map_err(|error| error.to_string())
    };
    let root = song_root(&note).unwrap();
    if fs::canonicalize(run(&["path", &workspace.id, "project"])?)
        .ok()
        .as_deref()
        != Some(root)
    {
        return Err("Music Projects could not match this song ID to the open folder.".into());
    }
    run(&["rename", &workspace.id, title])?;
    let file_path = fs::canonicalize(run(&["path", &workspace.id, "lyrics"])?)
        .map_err(|error| error.to_string())?;
    let content = fs::read_to_string(&file_path).map_err(|error| error.to_string())?;
    let song_workspace = load(&file_path)?;
    *selected.0.lock().map_err(|error| error.to_string())? = Some(file_path.clone());
    Ok(crate::Note {
        file_id: note_file_id(&file_path),
        file_path,
        content,
        outside_library: true,
        song_workspace,
        song_workspace_error: None,
    })
}
