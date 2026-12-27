use std::{
    fs,
    io::{Read, Seek, Write},
    path::{Path, PathBuf},
    sync::{LazyLock, Mutex},
    time::{Instant, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WebviewWindow};
use tauri_plugin_dialog::{
    DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_opener::OpenerExt;

mod song_workspace;
use song_workspace::{choose_song_set, open_song_set, rename_song_workspace, save_song_workspace};

const PAD: &str = "pad";
const ARCHIVE: &str = ".archive";
const SHORTCUT: &str = "Control+Alt+Shift+P";

#[derive(Default)]
struct SelectedFile(Mutex<Option<PathBuf>>);

#[derive(Default)]
struct OpenedFile(Mutex<Option<PathBuf>>);

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Note {
    file_id: Option<String>,
    file_path: PathBuf,
    content: String,
    outside_library: bool,
    song_workspace: Option<song_workspace::SongWorkspace>,
}

// A rename on the same filesystem preserves the inode and creation time.
#[cfg(unix)]
fn note_file_id(path: &std::path::Path) -> Option<String> {
    use std::os::unix::fs::MetadataExt;
    use std::time::UNIX_EPOCH;

    let metadata = fs::metadata(path).ok()?;
    let created = metadata.created().ok()?.duration_since(UNIX_EPOCH).ok()?;
    Some(format!(
        "{}:{}:{}",
        metadata.dev(),
        metadata.ino(),
        created.as_nanos()
    ))
}

#[cfg(not(unix))]
fn note_file_id(_path: &std::path::Path) -> Option<String> {
    None
}

fn notes_config(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?)
}

fn notes_folder(app: &AppHandle) -> Result<PathBuf, String> {
    let config = notes_config(app)?;
    match fs::read_to_string(config.join("notes-folder")) {
        Ok(path) => Ok(PathBuf::from(path)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            let folder = config.join("Notes");
            fs::create_dir_all(&folder).map_err(|error| error.to_string())?;
            Ok(folder)
        }
        Err(error) => Err(error.to_string()),
    }
}

fn is_note(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| {
            ["md", "markdown", "txt"]
                .iter()
                .any(|kind| ext.eq_ignore_ascii_case(kind))
        })
}

const ICLOUD_FOLDER: &str = "PhantomPad";

fn icloud_drive() -> Option<PathBuf> {
    let drive = PathBuf::from(std::env::var_os("HOME")?)
        .join("Library/Mobile Documents/com~apple~CloudDocs");
    drive.canonicalize().ok().filter(|drive| drive.is_dir())
}

// A note that iCloud has moved off this Mac leaves a hidden ".name.icloud"
// stub. Ask iCloud to bring the real file back and wait briefly for it.
async fn ensure_local(path: PathBuf) -> Result<(), String> {
    let stub = path
        .file_name()
        .map(|name| path.with_file_name(format!(".{}.icloud", name.to_string_lossy())));
    if path.exists() || !stub.is_some_and(|stub| stub.exists()) {
        return Ok(());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let _ = std::process::Command::new("brctl")
            .arg("download")
            .arg(&path)
            .status();
        for _ in 0..40 {
            if path.exists() {
                return Ok(());
            }
            std::thread::sleep(std::time::Duration::from_millis(250));
        }
        Err("This note is still downloading from iCloud. Try again in a moment.".to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

fn set_notes_folder(config: &Path, folder: &Path) -> Result<(), String> {
    let folder = folder
        .to_str()
        .ok_or("This folder name is not valid Unicode.")?;
    fs::create_dir_all(config).map_err(|error| error.to_string())?;
    fs::write(config.join("notes-folder.tmp"), folder).map_err(|error| error.to_string())?;
    fs::rename(config.join("notes-folder.tmp"), config.join("notes-folder"))
        .map_err(|error| error.to_string())
}

// Copies notes (and the archive) without ever overwriting. A different note
// with the same name is kept under a second name instead.
fn copy_notes(from: &Path, to: &Path) -> Result<(), String> {
    if !from.is_dir() {
        return Ok(());
    }
    fs::create_dir_all(to).map_err(|error| error.to_string())?;
    for entry in fs::read_dir(from).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let name = entry.file_name();
        let source = entry.path();
        let kind = entry.file_type().map_err(|error| error.to_string())?;
        let hidden = name.to_string_lossy().starts_with('.');
        if kind.is_dir() && (!hidden || name == ARCHIVE) {
            copy_notes(&source, &to.join(&name))?;
        } else if kind.is_file() && !hidden && is_note(&source) {
            let mut target = to.join(&name);
            if target.exists() {
                if fs::read(&source).ok() == fs::read(&target).ok() {
                    continue;
                }
                let stem = source.file_stem().unwrap_or_default().to_string_lossy();
                let extension = source.extension().unwrap_or_default().to_string_lossy();
                target = to.join(format!("{stem} (this Mac).{extension}"));
                if target.exists() {
                    continue;
                }
            }
            fs::copy(&source, &target).map_err(|error| error.to_string())?;
        }
    }
    Ok(())
}

#[derive(serde::Serialize)]
struct IcloudStatus {
    available: bool,
    enabled: bool,
}

fn icloud_status_for(app: &AppHandle) -> Result<IcloudStatus, String> {
    let drive = icloud_drive();
    let folder = notes_folder(app)?;
    let enabled = drive.as_ref().is_some_and(|drive| {
        folder.starts_with(drive)
            || folder
                .canonicalize()
                .is_ok_and(|folder| folder.starts_with(drive))
    });
    Ok(IcloudStatus {
        available: drive.is_some(),
        enabled,
    })
}

#[tauri::command]
async fn icloud_status(app: AppHandle) -> Result<IcloudStatus, String> {
    icloud_status_for(&app)
}

// Turning it on copies the notes into iCloud Drive and switches to that
// folder. Turning it off copies them back. Nothing is ever deleted.
#[tauri::command]
async fn set_icloud(app: AppHandle, enabled: bool) -> Result<IcloudStatus, String> {
    let config = notes_config(&app)?;
    let current = notes_folder(&app)?;
    let status = icloud_status_for(&app)?;
    if enabled && !status.enabled {
        let drive = icloud_drive()
            .ok_or("iCloud Drive is turned off. Turn it on in System Settings, then try again.")?;
        let target = drive.join(ICLOUD_FOLDER);
        copy_notes(&current, &target)?;
        fs::write(
            config.join("local-notes-folder"),
            current
                .to_str()
                .ok_or("This folder name is not valid Unicode.")?,
        )
        .map_err(|error| error.to_string())?;
        set_notes_folder(&config, &target)?;
    } else if !enabled && status.enabled {
        let local = fs::read_to_string(config.join("local-notes-folder"))
            .map(PathBuf::from)
            .ok()
            .filter(|folder| folder.is_dir())
            .unwrap_or_else(|| config.join("Notes"));
        copy_notes(&current, &local)?;
        set_notes_folder(&config, &local)?;
    }
    icloud_status_for(&app)
}

#[derive(serde::Serialize)]
struct Library {
    folder: PathBuf,
    notes: Vec<LibraryNote>,
    folders: Vec<String>,
}

#[derive(serde::Serialize)]
struct LibraryNote {
    path: PathBuf,
    excerpt: String,
    modified: Option<u64>,
}

#[tauri::command]
async fn list_notes(app: AppHandle, archived: bool) -> Result<Library, String> {
    let folder = notes_folder(&app)?;
    let root = if archived {
        folder.join(ARCHIVE)
    } else {
        folder.clone()
    };
    let mut notes = Vec::new();
    let mut folders = vec![root.clone()];
    if archived && !root.is_dir() {
        folders.clear();
    }
    while let Some(directory) = folders.pop() {
        for entry in fs::read_dir(&directory).map_err(|error| error.to_string())? {
            let entry = entry.map_err(|error| error.to_string())?;
            let name = entry.file_name().to_string_lossy().into_owned();
            let kind = entry.file_type().map_err(|error| error.to_string())?;
            let stored_in_icloud = name
                .strip_prefix('.')
                .and_then(|name| name.strip_suffix(".icloud"))
                .filter(|name| is_note(Path::new(name)));
            if let Some(real_name) = stored_in_icloud.filter(|_| kind.is_file()) {
                let modified = entry
                    .metadata()
                    .ok()
                    .and_then(|metadata| metadata.modified().ok())
                    .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
                    .map(|duration| duration.as_secs());
                notes.push(LibraryNote {
                    path: directory
                        .join(real_name)
                        .strip_prefix(&root)
                        .unwrap()
                        .to_owned(),
                    excerpt: "In iCloud. Downloads when you open it.".into(),
                    modified,
                });
                continue;
            }
            if name.starts_with('.') {
                continue;
            }
            let path = entry.path();
            if kind.is_dir() {
                folders.push(path);
            } else if kind.is_file() && is_note(&path) && path.to_str().is_some() {
                let mut buffer = Vec::new();
                let excerpt = fs::File::open(&path)
                    .and_then(|file| file.take(4096).read_to_end(&mut buffer))
                    .ok()
                    .map(|_| {
                        String::from_utf8_lossy(&buffer)
                            .lines()
                            .map(str::trim)
                            .find(|line| !line.is_empty() && !line.starts_with('#'))
                            .unwrap_or_default()
                            .chars()
                            .take(150)
                            .collect()
                    })
                    .unwrap_or_default();
                let modified = entry
                    .metadata()
                    .ok()
                    .and_then(|metadata| metadata.modified().ok())
                    .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
                    .map(|duration| duration.as_secs());
                notes.push(LibraryNote {
                    path: path.strip_prefix(&root).unwrap().to_owned(),
                    excerpt,
                    modified,
                });
            }
        }
    }
    notes.sort_by(|a, b| {
        b.modified
            .cmp(&a.modified)
            .then_with(|| a.path.cmp(&b.path))
    });
    let mut folders: Vec<String> = fs::read_dir(&root)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_dir()))
        .map(|entry| entry.file_name().to_string_lossy().into_owned())
        .filter(|name| !name.starts_with('.'))
        .collect();
    folders.sort();
    Ok(Library {
        folder,
        notes,
        folders,
    })
}

// Returns the path itself, or "name (2).ext", "name (3).ext" until it is free.
fn unique(path: PathBuf) -> PathBuf {
    let stem = path
        .file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();
    let extension = path
        .extension()
        .map(|ext| ext.to_string_lossy().into_owned());
    let mut target = path.clone();
    for copy in 2.. {
        if !target.exists() {
            break;
        }
        target = path.with_file_name(match &extension {
            Some(ext) => format!("{stem} ({copy}).{ext}"),
            None => format!("{stem} ({copy})"),
        });
    }
    target
}

// Moves a folder. If the target already exists the two are combined, and
// notes with the same name are kept side by side.
fn move_folder(source: &Path, target: &Path) -> Result<(), String> {
    if !target.exists() {
        fs::create_dir_all(target.parent().unwrap()).map_err(|error| error.to_string())?;
        return fs::rename(source, target).map_err(|error| error.to_string());
    }
    for entry in fs::read_dir(source).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let destination = target.join(entry.file_name());
        if entry
            .file_type()
            .map_err(|error| error.to_string())?
            .is_dir()
        {
            move_folder(&entry.path(), &destination)?;
        } else {
            fs::rename(entry.path(), unique(destination)).map_err(|error| error.to_string())?;
        }
    }
    fs::remove_dir(source).map_err(|error| error.to_string())
}

// A path made only of ordinary, non-hidden names (no "..", no leading dot).
fn plain_path(path: &Path) -> bool {
    path.components().all(|part| {
        matches!(part, std::path::Component::Normal(name)
            if !name.to_string_lossy().starts_with('.'))
    })
}

fn folder_name(name: &str) -> Result<&str, String> {
    let name = name.trim();
    if name.is_empty() || name.starts_with('.') || name.contains(['/', '\\', ':']) {
        return Err("Enter a name without slashes, colons, or a leading period.".into());
    }
    Ok(name)
}

#[tauri::command]
async fn create_note(
    app: AppHandle,
    selected: State<'_, SelectedFile>,
    folder: PathBuf,
    name: String,
) -> Result<Option<Note>, String> {
    let name = folder_name(&name)?;
    let name = name.strip_suffix(".md").unwrap_or(name);
    if !plain_path(&folder) {
        return Err("Choose a folder inside your notes folder.".into());
    }
    let directory = notes_folder(&app)?.join(folder);
    fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    let file_path = unique(directory.join(format!("{name}.md")));
    fs::write(&file_path, "").map_err(|error| error.to_string())?;
    *selected.0.lock().map_err(|error| error.to_string())? = Some(file_path.clone());
    Ok(Some(Note {
        file_id: note_file_id(&file_path),
        file_path,
        content: String::new(),
        outside_library: false,
        song_workspace: None,
    }))
}

#[tauri::command]
async fn create_folder(app: AppHandle, name: String) -> Result<(), String> {
    let target = notes_folder(&app)?.join(folder_name(&name)?);
    if target.exists() {
        return Err("A folder with that name already exists.".into());
    }
    fs::create_dir_all(target).map_err(|error| error.to_string())
}

#[tauri::command]
async fn rename_folder(app: AppHandle, name: String, new_name: String) -> Result<(), String> {
    let root = notes_folder(&app)?;
    let (source, target) = (
        root.join(folder_name(&name)?),
        root.join(folder_name(&new_name)?),
    );
    if source == target {
        return Ok(());
    }
    if !source.is_dir() {
        return Err("That folder no longer exists.".into());
    }
    move_folder(&source, &target)
}

#[tauri::command]
async fn set_folder_archived(app: AppHandle, name: String, archived: bool) -> Result<(), String> {
    let root = notes_folder(&app)?;
    let name = folder_name(&name)?.to_owned();
    let (from, to) = if archived {
        (root.clone(), root.join(ARCHIVE))
    } else {
        (root.join(ARCHIVE), root)
    };
    if !from.join(&name).is_dir() {
        return Err("That folder no longer exists.".into());
    }
    move_folder(&from.join(&name), &to.join(&name))
}

#[tauri::command]
async fn set_archived(
    app: AppHandle,
    relative_path: PathBuf,
    archived: bool,
) -> Result<(), String> {
    use std::path::Component;
    if !relative_path
        .components()
        .all(|part| matches!(part, Component::Normal(_)))
        || !is_note(&relative_path)
    {
        return Err("Choose a note from your notes folder.".into());
    }
    let folder = notes_folder(&app)?
        .canonicalize()
        .map_err(|error| error.to_string())?;
    let (from, to) = if archived {
        (folder.clone(), folder.join(ARCHIVE))
    } else {
        (folder.join(ARCHIVE), folder.clone())
    };
    ensure_local(from.join(&relative_path)).await?;
    let source = from
        .join(&relative_path)
        .canonicalize()
        .map_err(|error| error.to_string())?;
    if !source.starts_with(&from.canonicalize().map_err(|error| error.to_string())?)
        || !source.is_file()
    {
        return Err("Choose a note from your notes folder.".into());
    }
    let target = unique(to.join(&relative_path));
    fs::create_dir_all(target.parent().unwrap()).map_err(|error| error.to_string())?;
    fs::rename(source, target).map_err(|error| error.to_string())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct RelocatedNote {
    previous_path: PathBuf,
    file_path: PathBuf,
    file_id: Option<String>,
}

fn relocate_note(previous_path: PathBuf, file_path: PathBuf) -> Result<RelocatedNote, String> {
    if previous_path != file_path {
        fs::rename(&previous_path, &file_path).map_err(|error| error.to_string())?;
    }
    Ok(RelocatedNote {
        file_id: note_file_id(&file_path),
        previous_path,
        file_path,
    })
}

#[tauri::command]
async fn rename_note(
    app: AppHandle,
    relative_path: PathBuf,
    new_name: String,
) -> Result<RelocatedNote, String> {
    use std::path::Component;
    let name = new_name.trim();
    if name.is_empty()
        || name.starts_with('.')
        || name.contains(['/', '\\', ':'])
        || !relative_path
            .components()
            .all(|part| matches!(part, Component::Normal(_)))
        || !is_note(&relative_path)
    {
        return Err("Enter a name without slashes, colons, or a leading period.".into());
    }
    let folder = notes_folder(&app)?
        .canonicalize()
        .map_err(|error| error.to_string())?;
    ensure_local(folder.join(&relative_path)).await?;
    let source = folder
        .join(&relative_path)
        .canonicalize()
        .map_err(|error| error.to_string())?;
    if !source.starts_with(&folder) || !source.is_file() {
        return Err("Choose a note from your notes folder.".into());
    }
    let extension = source
        .extension()
        .map(|ext| ext.to_string_lossy().into_owned())
        .unwrap_or_default();
    let name = name.strip_suffix(&format!(".{extension}")).unwrap_or(name);
    let target = source.with_file_name(format!("{name}.{extension}"));
    if target != source && target.exists() {
        return Err("A note with that name already exists here.".into());
    }
    relocate_note(source, target)
}

#[tauri::command]
async fn move_note(
    app: AppHandle,
    relative_path: PathBuf,
    folder: PathBuf,
) -> Result<RelocatedNote, String> {
    if !plain_path(&relative_path) || !plain_path(&folder) || !is_note(&relative_path) {
        return Err("Choose a note and a folder inside your notes folder.".into());
    }
    let root = notes_folder(&app)?
        .canonicalize()
        .map_err(|error| error.to_string())?;
    ensure_local(root.join(&relative_path)).await?;
    let source = root
        .join(&relative_path)
        .canonicalize()
        .map_err(|error| error.to_string())?;
    if !source.starts_with(&root) || !source.is_file() {
        return Err("Choose a note from your notes folder.".into());
    }
    let target = root.join(&folder).join(source.file_name().unwrap());
    if target == source {
        return relocate_note(source, target);
    }
    if target.exists() {
        return Err("A note with that name already exists in that folder.".into());
    }
    fs::create_dir_all(target.parent().unwrap()).map_err(|error| error.to_string())?;
    relocate_note(source, target)
}

#[tauri::command]
async fn choose_notes_folder(window: WebviewWindow) -> Result<(), String> {
    let Some(folder) = window
        .dialog()
        .file()
        .set_parent(&window)
        .blocking_pick_folder()
    else {
        return Ok(());
    };
    let folder = folder.into_path().map_err(|error| error.to_string())?;
    let folder = folder.canonicalize().map_err(|error| error.to_string())?;
    set_notes_folder(&notes_config(window.app_handle())?, &folder)
}

#[tauri::command]
async fn open_note(
    app: AppHandle,
    selected: State<'_, SelectedFile>,
    relative_path: PathBuf,
) -> Result<Option<Note>, String> {
    let folder = notes_folder(&app)?
        .canonicalize()
        .map_err(|error| error.to_string())?;
    ensure_local(folder.join(&relative_path)).await?;
    let file_path = folder
        .join(relative_path)
        .canonicalize()
        .map_err(|error| error.to_string())?;
    if !file_path.starts_with(&folder) || !is_note(&file_path) || !file_path.is_file() {
        return Err("Choose a note from your notes folder.".into());
    }
    let content = fs::read_to_string(&file_path).map_err(|error| error.to_string())?;
    *selected.0.lock().map_err(|error| error.to_string())? = Some(file_path.clone());
    Ok(Some(Note {
        file_id: note_file_id(&file_path),
        song_workspace: song_workspace::load(&file_path)?,
        file_path,
        content,
        outside_library: false,
    }))
}

#[tauri::command]
async fn open_file(
    window: WebviewWindow,
    selected: State<'_, SelectedFile>,
) -> Result<Option<Note>, String> {
    let Some(path) = window
        .dialog()
        .file()
        .set_parent(&window)
        .add_filter("Notes", &["md", "markdown", "txt"])
        .add_filter("All Files", &["*"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = path.into_path().map_err(|error| error.to_string())?;
    read_opened_note(window.app_handle(), &selected, path)
}

fn read_opened_note(
    app: &AppHandle,
    selected: &SelectedFile,
    path: PathBuf,
) -> Result<Option<Note>, String> {
    let file_path = path.canonicalize().map_err(|error| error.to_string())?;
    let content = fs::read_to_string(&file_path).map_err(|error| error.to_string())?;
    let song_workspace = song_workspace::load(&file_path)?;
    *selected.0.lock().map_err(|error| error.to_string())? = Some(file_path.clone());
    let outside_library = notes_folder(app)
        .and_then(|folder| folder.canonicalize().map_err(|error| error.to_string()))
        .map_or(true, |folder| {
            !file_path
                .canonicalize()
                .is_ok_and(|path| path.starts_with(folder))
        });
    Ok(Some(Note {
        file_id: note_file_id(&file_path),
        file_path,
        content,
        outside_library,
        song_workspace,
    }))
}

#[tauri::command]
fn take_opened_file(
    app: AppHandle,
    selected: State<'_, SelectedFile>,
    pending: State<'_, OpenedFile>,
) -> Result<Option<Note>, String> {
    let path = pending.0.lock().map_err(|error| error.to_string())?.take();
    match path {
        Some(path) => read_opened_note(&app, &selected, path),
        None => Ok(None),
    }
}

#[derive(Debug, PartialEq, serde::Serialize)]
#[serde(untagged)]
enum SaveError {
    // The note no longer holds what PhantomPad last read or wrote. `outside`
    // is what it holds now, or nothing when the note is gone from its place.
    Changed {
        conflict: bool,
        outside: Option<String>,
    },
    Failed(String),
}

impl SaveError {
    fn changed(outside: Option<String>) -> Self {
        Self::Changed {
            conflict: true,
            outside,
        }
    }
}

impl<T: ToString> From<T> for SaveError {
    fn from(error: T) -> Self {
        Self::Failed(error.to_string())
    }
}

// Checks and writes through one open file, so nothing slips in between and a
// note that was moved away is never recreated in its old place.
fn write_note(path: &Path, content: &str, expected: Option<&str>) -> Result<(), SaveError> {
    let mut file = match fs::OpenOptions::new().read(true).write(true).open(path) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Err(SaveError::changed(None));
        }
        file => file?,
    };
    let mut current = Vec::new();
    file.read_to_end(&mut current)?;
    if current == content.as_bytes() {
        return Ok(());
    }
    if expected.is_some_and(|expected| current != expected.as_bytes()) {
        return Err(SaveError::changed(Some(
            String::from_utf8_lossy(&current).into_owned(),
        )));
    }
    file.rewind()?;
    file.write_all(content.as_bytes())?;
    file.set_len(content.len() as u64)?;
    Ok(())
}

fn selected_note(selected: &SelectedFile, path: &Path) -> Result<(), String> {
    let selected = selected.0.lock().map_err(|error| error.to_string())?;
    if selected.as_deref() != Some(path) {
        return Err("Open this file from PhantomPad before saving to it.".into());
    }
    Ok(())
}

// The open note as it is on disk now, or nothing when it is no longer there.
#[tauri::command]
async fn read_note(
    selected: State<'_, SelectedFile>,
    file_path: PathBuf,
) -> Result<Option<String>, String> {
    selected_note(&selected, &file_path)?;
    ensure_local(file_path.clone()).await?;
    match fs::read_to_string(&file_path) {
        Ok(content) => Ok(Some(content)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string()),
    }
}

// Keeps a second version beside the open note, never over another file.
#[tauri::command]
async fn save_beside(
    selected: State<'_, SelectedFile>,
    file_path: PathBuf,
    label: String,
    content: String,
) -> Result<PathBuf, String> {
    selected_note(&selected, &file_path)?;
    write_beside(&file_path, &label, &content)
}

fn write_beside(path: &Path, label: &str, content: &str) -> Result<PathBuf, String> {
    let label = folder_name(label)?;
    let stem = path.file_stem().unwrap_or_default().to_string_lossy();
    let extension = path.extension().unwrap_or_default().to_string_lossy();
    let target = unique(path.with_file_name(format!("{stem} ({label}).{extension}")));
    fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&target)
        .and_then(|mut file| file.write_all(content.as_bytes()))
        .map_err(|error| error.to_string())?;
    Ok(target)
}

#[tauri::command]
async fn save_file(
    window: WebviewWindow,
    selected: State<'_, SelectedFile>,
    file_path: Option<PathBuf>,
    content: String,
    suggested_name: Option<String>,
    destination: Option<PathBuf>,
    expected: Option<String>,
) -> Result<Option<PathBuf>, SaveError> {
    if let Some(relative) = destination {
        use std::path::Component;
        if !relative
            .components()
            .all(|part| matches!(part, Component::Normal(_)))
            || !is_note(&relative)
        {
            return Err("Enter a valid note name.".into());
        }
        let root = notes_folder(window.app_handle())?
            .canonicalize()
            .map_err(|error| error.to_string())?;
        let candidate = root.join(relative);
        let parent = candidate
            .parent()
            .unwrap()
            .canonicalize()
            .map_err(|error| error.to_string())?;
        if !parent.starts_with(&root) {
            return Err("Choose a folder inside Notes.".into());
        }
        let path = parent.join(candidate.file_name().unwrap());
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
            .map_err(|error| {
                if error.kind() == std::io::ErrorKind::AlreadyExists {
                    "A note with that name already exists. Use another name.".into()
                } else {
                    error.to_string()
                }
            })?;
        if let Err(error) = file.write_all(content.as_bytes()) {
            drop(file);
            let _ = fs::remove_file(&path);
            return Err(error.into());
        }
        *selected.0.lock().map_err(|error| error.to_string())? = Some(path.clone());
        return Ok(Some(path));
    }

    let path = match file_path {
        Some(path) => {
            selected_note(&selected, &path)?;
            ensure_local(path.clone()).await?;
            write_note(&path, &content, expected.as_deref())?;
            return Ok(Some(path));
        }
        None => {
            let mut dialog = window
                .dialog()
                .file()
                .set_parent(&window)
                .set_file_name(suggested_name.unwrap_or_else(|| "Untitled.md".into()))
                .add_filter("Markdown", &["md", "markdown"])
                .add_filter("Plain Text", &["txt"]);
            if let Ok(folder) = notes_folder(window.app_handle()) {
                dialog = dialog.set_directory(folder);
            }
            let Some(path) = dialog.blocking_save_file() else {
                return Ok(None);
            };
            path.into_path().map_err(|error| error.to_string())?
        }
    };
    fs::write(&path, content).map_err(|error| error.to_string())?;
    *selected.0.lock().map_err(|error| error.to_string())? = Some(path.clone());
    Ok(Some(path))
}

#[tauri::command]
async fn confirm_unsaved(app: AppHandle) -> &'static str {
    match app
        .dialog()
        .message("Save your changes before leaving this note?")
        .title("Unsaved Changes")
        .buttons(MessageDialogButtons::YesNoCancelCustom(
            "Save".into(),
            "Discard Changes".into(),
            "Cancel".into(),
        ))
        .blocking_show_with_result()
    {
        MessageDialogResult::Yes => "save",
        MessageDialogResult::No => "discard",
        MessageDialogResult::Custom(label) if label == "Save" => "save",
        MessageDialogResult::Custom(label) if label == "Discard Changes" => "discard",
        _ => "cancel",
    }
}

#[tauri::command]
async fn show_error(app: AppHandle, message: String) {
    app.dialog()
        .message(message)
        .kind(MessageDialogKind::Error)
        .blocking_show();
}

#[tauri::command]
fn render_markdown(source: &str) -> String {
    use pulldown_cmark::{html, Event, Options, Parser};

    let options =
        Options::ENABLE_TABLES | Options::ENABLE_STRIKETHROUGH | Options::ENABLE_TASKLISTS;
    let events = Parser::new_ext(source, options).map(|event| match event {
        Event::Html(text) | Event::InlineHtml(text) => Event::Text(text),
        event => event,
    });
    let mut output = String::new();
    html::push_html(&mut output, events);
    ammonia::Builder::default()
        .rm_tags(&["img"])
        .add_tags(&["input"])
        .add_tag_attributes("input", &["type", "checked", "disabled"])
        .url_schemes(["http", "https"].into_iter().collect())
        .clean(&output)
        .to_string()
}

#[tauri::command]
fn open_link(app: AppHandle, url: String) -> Result<(), String> {
    let parsed = tauri::Url::parse(&url).map_err(|error| error.to_string())?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Ok(());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn hide_window(window: WebviewWindow) -> tauri::Result<()> {
    window.hide()
}

#[tauri::command]
fn set_zoom(window: WebviewWindow, scale: f64) -> tauri::Result<()> {
    window.set_zoom(scale)
}

#[tauri::command]
fn minimize_window(window: WebviewWindow) -> tauri::Result<()> {
    window.minimize()
}

static STARTED: LazyLock<Instant> = LazyLock::new(Instant::now);

// Milliseconds this Mac has been awake since the first call. Instant uses
// CLOCK_UPTIME_RAW on macOS, which stands still during sleep.
#[tauri::command]
fn awake_time() -> u64 {
    STARTED.elapsed().as_millis() as u64
}

// The band of the pad, from its top edge, where the song chain sits.
static QUIET_AREA: Mutex<(f64, f64)> = Mutex::new((0.0, 0.0));

#[tauri::command]
fn set_quiet_area(top: f64, bottom: f64) {
    *QUIET_AREA.lock().unwrap() = (top, bottom);
}

#[tauri::command]
fn focus_pad(app: AppHandle) {
    show_pad(&app, true);
}

#[tauri::command]
fn exit_app(app: AppHandle) {
    app.exit(0);
}

#[cfg(target_os = "macos")]
tauri_nspanel::tauri_panel! {
    panel!(PhantomPanel {
        config: {
            can_become_key_window: true,
            can_become_main_window: false
        }
    })
}

// WebKit always asks a panel for the keyboard. Leave it with the app in use,
// such as Ableton, when the click lands on the song chain.
#[cfg(target_os = "macos")]
fn keep_keyboard_on_chain_clicks(window: &WebviewWindow) -> tauri::Result<()> {
    use objc2::{
        ffi::class_addMethod,
        runtime::{AnyObject, Bool, Imp, Sel},
        sel, MainThreadMarker,
    };
    use objc2_app_kit::{NSApplication, NSView};

    extern "C-unwind" fn needs_panel_to_become_key(view: &NSView, _: Sel) -> Bool {
        let main_thread = MainThreadMarker::new().unwrap();
        let Some(event) = NSApplication::sharedApplication(main_thread).currentEvent() else {
            return Bool::YES;
        };
        let point = view.convertPoint_fromView(event.locationInWindow(), None);
        let from_top = if view.isFlipped() {
            point.y
        } else {
            view.bounds().size.height - point.y
        };
        let (top, bottom) = *QUIET_AREA.lock().unwrap();
        Bool::new(from_top < top || from_top >= bottom)
    }

    window.with_webview(|webview| unsafe {
        let class = (*webview.inner().cast::<AnyObject>()).class();
        class_addMethod(
            (class as *const objc2::runtime::AnyClass).cast_mut(),
            sel!(needsPanelToBecomeKey),
            std::mem::transmute::<extern "C-unwind" fn(&'static NSView, Sel) -> Bool, Imp>(
                needs_panel_to_become_key,
            ),
            c"B@:".as_ptr(),
        );
    })
}

// The part of the title bar that must stay on a display to be draggable.
#[cfg(any(target_os = "macos", test))]
const GRIP: (f64, f64) = (120.0, 40.0);

// Rectangles are (x, y, width, height) with y pointing up, as in AppKit.
// Returns a new origin only when no display shows enough of the title bar.
#[cfg(any(target_os = "macos", test))]
fn reachable_origin(
    pad: (f64, f64, f64, f64),
    displays: &[(f64, f64, f64, f64)],
) -> Option<(f64, f64)> {
    let (x, y, width, height) = pad;
    let distance = |origin: &(f64, f64)| (origin.0 - x).hypot(origin.1 - y);
    displays
        .iter()
        .map(|&(left, bottom, w, h)| {
            (
                x.clamp(left + GRIP.0 - width, left + w - GRIP.0),
                (y + height).clamp(bottom + GRIP.1, bottom + h) - height,
            )
        })
        .min_by(|a, b| distance(a).total_cmp(&distance(b)))
        .filter(|origin| distance(origin) > 0.5)
}

// Displays can sit at different heights, so a drag from one to another can
// leave the title bar in the empty space above a display. Main thread only.
#[cfg(target_os = "macos")]
fn keep_reachable(app: &AppHandle) {
    use objc2::MainThreadMarker;
    use objc2_app_kit::NSScreen;
    use objc2_foundation::{NSPoint, NSRect};
    use tauri_nspanel::ManagerExt;

    let (Some(main_thread), Ok(panel)) = (MainThreadMarker::new(), app.get_webview_panel(PAD))
    else {
        return;
    };
    let rect = |r: NSRect| (r.origin.x, r.origin.y, r.size.width, r.size.height);
    let displays: Vec<_> = NSScreen::screens(main_thread)
        .iter()
        .map(|screen| rect(screen.visibleFrame()))
        .collect();
    let panel = panel.as_panel();
    if let Some((x, y)) = reachable_origin(rect(panel.frame()), &displays) {
        panel.setFrameOrigin(NSPoint::new(x, y));
    }
}

// Waits for the mouse button to be released so a drag is never interrupted.
#[cfg(target_os = "macos")]
fn keep_reachable_after_drag(app: &AppHandle) {
    use objc2_app_kit::NSEvent;
    use std::sync::atomic::{AtomicBool, Ordering};

    static WAITING: AtomicBool = AtomicBool::new(false);
    if WAITING.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        while NSEvent::pressedMouseButtons() != 0 {
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        WAITING.store(false, Ordering::SeqCst);
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || keep_reachable(&handle));
    });
}

fn show_pad(app: &AppHandle, focus: bool) {
    if let Some(window) = app.get_webview_window(PAD) {
        let _ = window.unminimize();
        #[cfg(target_os = "macos")]
        {
            let handle = app.clone();
            let _ = app.run_on_main_thread(move || keep_reachable(&handle));
        }

        #[cfg(target_os = "macos")]
        {
            use tauri_nspanel::ManagerExt;
            if let Ok(panel) = app.get_webview_panel(PAD) {
                if focus {
                    panel.show_and_make_key();
                } else {
                    panel.show();
                }
                return;
            }
        }

        let _ = window.show();
        if focus {
            let _ = window.set_focus();
        }
    }
}

fn build_pad(app: &AppHandle) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    {
        use objc2_app_kit::{NSAccessibility, NSAccessibilityUnknownSubrole};
        use tauri::utils::config::BackgroundThrottlingPolicy;
        use tauri_nspanel::{CollectionBehavior, PanelBuilder, PanelLevel, StyleMask};

        let panel = PanelBuilder::<_, PhantomPanel>::new(app, PAD)
            .title("PhantomPad")
            .size(tauri::Size::Logical(tauri::LogicalSize::new(420.0, 720.0)))
            .level(PanelLevel::ScreenSaver)
            .hides_on_deactivate(false)
            .becomes_key_only_if_needed(true)
            .transparent(true)
            .has_shadow(false)
            .collection_behavior(
                CollectionBehavior::new()
                    .can_join_all_spaces()
                    .full_screen_auxiliary()
                    .stationary(),
            )
            .add_style_mask(StyleMask::empty().nonactivating_panel().resizable())
            .with_window(|window| {
                // Panel transparency alone does not clear the WKWebView background.
                window
                    .transparent(true)
                    .visible(false)
                    .focused(false)
                    .decorations(false)
                    .min_inner_size(280.0, 240.0)
                    .skip_taskbar(true)
                    // One click on the song chain is enough from another app.
                    .accept_first_mouse(true)
                    // Keep the song timer counting while the pad is hidden.
                    .background_throttling(BackgroundThrottlingPolicy::Throttle)
            })
            .build()?;

        // AeroSpace tiles AXStandardWindow even when the panel joins all Spaces.
        unsafe {
            panel
                .as_panel()
                .setAccessibilitySubrole(Some(NSAccessibilityUnknownSubrole));
            panel.as_panel().setAccessibilityCloseButton(None);
        }
        if let Some(window) = app.get_webview_window(PAD) {
            keep_keyboard_on_chain_clicks(&window)?;
        }
    }

    #[cfg(not(target_os = "macos"))]
    tauri::WebviewWindowBuilder::new(app, PAD, tauri::WebviewUrl::default())
        .title("PhantomPad")
        .inner_size(420.0, 720.0)
        .min_inner_size(280.0, 240.0)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .build()?;

    Ok(())
}

fn main() {
    use tauri_plugin_window_state::StateFlags;

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            show_pad(app, true)
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::POSITION | StateFlags::SIZE)
                .build(),
        )
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _, event| {
                    if event.state != ShortcutState::Pressed {
                        return;
                    }
                    if let Some(window) = app.get_webview_window(PAD) {
                        if window.is_visible().unwrap_or(false)
                            && !window.is_minimized().unwrap_or(false)
                        {
                            let _ = window.hide();
                        } else {
                            show_pad(app, true);
                        }
                    }
                })
                .build(),
        )
        .manage(SelectedFile::default())
        .manage(OpenedFile::default())
        .invoke_handler(tauri::generate_handler![
            list_notes,
            set_archived,
            create_note,
            create_folder,
            rename_folder,
            set_folder_archived,
            rename_note,
            move_note,
            icloud_status,
            set_icloud,
            choose_notes_folder,
            open_note,
            open_file,
            take_opened_file,
            open_song_set,
            choose_song_set,
            rename_song_workspace,
            save_song_workspace,
            read_note,
            save_beside,
            save_file,
            confirm_unsaved,
            show_error,
            render_markdown,
            open_link,
            hide_window,
            minimize_window,
            set_zoom,
            awake_time,
            set_quiet_area,
            focus_pad,
            exit_app
        ])
        .on_window_event(|window, event| match event {
            tauri::WindowEvent::CloseRequested { api, .. } => {
                api.prevent_close();
                let _ = window.hide();
            }
            #[cfg(target_os = "macos")]
            tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) => {
                keep_reachable_after_drag(window.app_handle());
            }
            _ => {}
        })
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            build_pad(app.handle())?;
            show_pad(app.handle(), false);
            if let Err(error) = app.global_shortcut().register(SHORTCUT) {
                eprintln!("Could not register PhantomPad shortcut: {error}");
            }
            Ok(())
        });

    #[cfg(target_os = "macos")]
    let builder = builder.plugin(tauri_nspanel::init());

    builder
        .build(tauri::generate_context!())
        .expect("could not start PhantomPad")
        .run(|app, event| match event {
            RunEvent::ExitRequested {
                api, code: None, ..
            } => {
                api.prevent_exit();
                let _ = app.emit_to(PAD, "request-quit", ());
            }
            #[cfg(target_os = "macos")]
            RunEvent::Reopen { .. } => show_pad(app, true),
            #[cfg(target_os = "macos")]
            RunEvent::Opened { urls } => {
                if let Some(path) = urls
                    .into_iter()
                    .filter_map(|url| url.to_file_path().ok())
                    .find(|path| is_note(path) && path.is_file())
                {
                    *app.state::<OpenedFile>().0.lock().unwrap() = Some(path);
                    show_pad(app, true);
                    let _ = app.emit_to(PAD, "open-document", ());
                }
            }
            _ => {}
        });
}

#[cfg(test)]
mod tests {
    use super::{
        copy_notes, move_folder, reachable_origin, render_markdown, write_beside, write_note,
        SaveError,
    };

    #[test]
    fn the_title_bar_always_stays_on_a_display() {
        let displays = [(0.0, 0.0, 2560.0, 1415.0), (2560.0, 0.0, 1728.0, 1085.0)];
        for (name, x, y, expected) in [
            ("in view", 100.0, 300.0, None),
            ("spans both", 2400.0, 300.0, None),
            ("bottom hangs off", 100.0, -800.0, None),
            (
                "above the lower display",
                3259.0,
                310.0,
                Some((3259.0, 145.0)),
            ),
            ("below every display", 100.0, -1000.0, Some((100.0, -900.0))),
            ("display unplugged", 6000.0, 0.0, Some((4168.0, 0.0))),
        ] {
            let pad = (x, y, 417.0, 940.0);
            assert_eq!(reachable_origin(pad, &displays), expected, "{name}");
        }
    }

    #[test]
    fn moving_a_folder_onto_another_combines_them_without_losing_notes() {
        let root = std::env::temp_dir().join(format!("phantompad-merge-{}", std::process::id()));
        std::fs::create_dir_all(root.join("Imported")).unwrap();
        std::fs::create_dir_all(root.join("songs")).unwrap();
        std::fs::write(root.join("Imported/a.md"), "imported").unwrap();
        std::fs::write(root.join("Imported/b.md"), "only here").unwrap();
        std::fs::write(root.join("songs/a.md"), "song").unwrap();
        move_folder(&root.join("Imported"), &root.join("songs")).unwrap();
        assert!(!root.join("Imported").exists());
        assert_eq!(
            std::fs::read_to_string(root.join("songs/a.md")).unwrap(),
            "song"
        );
        assert_eq!(
            std::fs::read_to_string(root.join("songs/a (2).md")).unwrap(),
            "imported"
        );
        assert!(root.join("songs/b.md").exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn copying_notes_never_overwrites_and_keeps_differing_copies() {
        let root = std::env::temp_dir().join(format!("phantompad-copy-{}", std::process::id()));
        let (from, to) = (root.join("from"), root.join("to"));
        std::fs::create_dir_all(from.join(".archive")).unwrap();
        std::fs::create_dir_all(from.join(".git")).unwrap();
        std::fs::create_dir_all(&to).unwrap();
        std::fs::write(from.join("a.md"), "mine").unwrap();
        std::fs::write(from.join("same.md"), "same").unwrap();
        std::fs::write(from.join(".archive/old.md"), "old").unwrap();
        std::fs::write(from.join(".git/x.md"), "no").unwrap();
        std::fs::write(from.join("image.png"), "no").unwrap();
        std::fs::write(to.join("a.md"), "theirs").unwrap();
        std::fs::write(to.join("same.md"), "same").unwrap();
        copy_notes(&from, &to).unwrap();
        assert_eq!(std::fs::read_to_string(to.join("a.md")).unwrap(), "theirs");
        assert_eq!(
            std::fs::read_to_string(to.join("a (this Mac).md")).unwrap(),
            "mine"
        );
        assert!(!to.join("same (this Mac).md").exists());
        assert!(to.join(".archive/old.md").exists());
        assert!(!to.join(".git").exists() && !to.join("image.png").exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn saving_never_overwrites_or_recreates_a_note_changed_elsewhere() {
        let root = std::env::temp_dir().join(format!("phantompad-save-{}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        let note = root.join("note.md");
        let read = |path: &std::path::Path| std::fs::read_to_string(path).unwrap();
        std::fs::write(&note, "a longer first draft").unwrap();
        write_note(&note, "mine", Some("a longer first draft")).unwrap();
        assert_eq!(read(&note), "mine");

        std::fs::write(&note, "mine and theirs").unwrap();
        assert_eq!(
            write_note(&note, "mine, edited", Some("mine")),
            Err(SaveError::changed(Some("mine and theirs".into())))
        );
        assert_eq!(read(&note), "mine and theirs");
        let first = write_beside(&note, "my edits", "mine, edited").unwrap();
        let second = write_beside(&note, "my edits", "again").unwrap();
        assert_eq!(first.file_name().unwrap(), "note (my edits).md");
        assert_eq!(
            (read(&first), read(&second)),
            ("mine, edited".into(), "again".into())
        );

        std::fs::rename(&note, root.join("moved.md")).unwrap();
        assert_eq!(
            write_note(&note, "mine, edited", Some("mine and theirs")),
            Err(SaveError::changed(None))
        );
        assert!(!note.exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn preview_renders_markdown_without_active_content() {
        let preview = render_markdown(
            "# Draft\n\n- [x] Saved\n\n<iframe src=\"https://example.com\"></iframe>\n\n[unsafe](javascript:alert(1))\n\n[safe](https://example.com)",
        );
        assert!(preview.contains("<h1>Draft</h1>"));
        assert!(preview.contains("type=\"checkbox\""));
        assert!(preview.contains("checked="));
        assert!(!preview.contains("<iframe"));
        assert!(!preview.contains("href=\"javascript:"));
        assert!(preview.contains("href=\"https://example.com\""));
    }
}
