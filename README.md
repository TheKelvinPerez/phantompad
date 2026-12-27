<p align="center">
  <img src="assets/icon.png" width="160" alt="PhantomPad paper ghost icon">
</p>

# PhantomPad

A transparent Markdown notepad built with Tauri. It stays above your work and follows you across
macOS workspaces, including AeroSpace. Keep a thought, a checklist, or a reference
close by without switching away from what you are doing.

## Why I built it

PhantomPad was inspired by **GhostPad by yahitscara**. I liked its simple,
transparent notepad idea, but I couldn't get the updates I needed or reach its
website, so I recreated it for my own workflow. PhantomPad adds a macOS panel
that works with AeroSpace, safer file handling, and a modern sans serif editor.

The original [GhostPad repository](https://github.com/yahitscara/GhostPad) and
[website](https://ghostpad.io/) were unavailable when checked on November 15,
2026. That describes their availability at the time, not their future status.
PhantomPad is an independent project and is not affiliated with GhostPad.

## Features

- Transparent, always-on-top editor with adjustable opacity.
- A macOS panel that follows workspace changes without taking over the active app.
- Switch between Markdown source and a rendered preview from the top bar.
- Open and save Markdown or plain text files, including files in an Obsidian vault.
- Picks up changes other apps make to the open note, and asks before saving when
  you both changed it.
- Autosave every two seconds after a file has a saved location.
- Save, discard, and cancel protection before opening, creating, or quitting a note.
- An optional song chain for song notes. Choose Show song steps in the menu to see
  the steps of a song, a timer for the current one, a 20 hour limit, and planned
  against real time when the song is finished.
- Light and dark themes, optional dimming, and persistent window bounds.
- Native system sans serif typography and a dedicated app icon.
- Launch from Vicinae or another macOS application launcher.

Preview renders headings, lists, task lists, tables, quotes, and code blocks.
Click Edit to return to the source at the original selection. Files stay in Markdown.

### Ableton song workspace

On a Mac with the Music Projects launcher configured, run
`music-project new-song` to create the next song from the configured Ableton
starter. Run `music-project open-song <ID>` to open its Beat and PhantomPad
note. Use `--note-only` to open the note by itself. An installed build with
document opening support is required for the launcher handoff.

The current view label opens the song menu.

- Choose **Preview** to read the rendered Markdown, or press **⌘E** to switch
  between Lyrics and Preview. **Song sheet** and **Cue** are also in the menu.
- Press **⌘S** or choose **Save now** to record the current lyrics in **History**.
  Autosave writes the draft as you work. Repeated saves of identical lyrics
  skip the duplicate History entry.
- In **History**, open a saved version and select **Compare with previous save**
  to see what changed when you saved. Use **Compare with live lyrics** to
  compare against the current draft. To bring back a matching section, select
  **Restore** for that section and confirm. PhantomPad records a recovery
  version of your draft first.
- Put alternate lines and ideas under `## Archive` in Lyrics. **Song archive**
  shows those lines on their own. **Song sheet** and **Cue** skip them.

The set button links or opens local Ableton sets and keeps the same note across
versions. **Show song steps** adds the compact timer. Click the countdown to
show the full steps and controls.

Keep `00_Project Info/Lyrics.md` and its adjacent `.phantompad-song.json` with
the Live Project when moving it. The Markdown holds the live lyrics and Archive.
The local metadata file holds set links, Mix Notes, and saved checkpoints.
For Music Mode notes without a linked Ableton project, History stays on this Mac.

## Install on macOS

Download the Apple Silicon ZIP from [Releases](https://github.com/TheKelvinPerez/phantompad/releases),
extract it, and copy **PhantomPad.app** into `~/Applications` or `/Applications`.
Then search for **PhantomPad** in your launcher.

The provided build is locally ad-hoc signed, not Developer ID signed or Apple
notarized. macOS may prevent it from opening. You can build it yourself using the
instructions below. Intel builds can be produced on an Intel Mac; an Intel
release binary is not currently provided.

PhantomPad runs as an accessory app, so it intentionally has no persistent Dock
icon. Launching it again restores a hidden pad. Quit a running copy before
replacing its application bundle.

## Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| Show or hide the pad | Control + Option + Shift + P |
| New note | Command + N |
| Search the Notes library | Command + F |
| Move through the Notes library and open a note | Up, Down, Return |
| Open file | Command + O |
| Save now and record changed lyrics in History in Music Mode | Command + S |
| Toggle Markdown Preview from Write or Lyrics | Command + E |
| Cue previous line | Up, Left, Control + F |
| Cue next line | Down, Right, Control + G |
| Go back from a song view or note | Command + [ |
| Minimize | Command + M |
| Quit with unsaved-change protection | Command + Q |
| Make text and buttons bigger or smaller | Command + Plus, Command + Minus |
| Return to normal size | Command + 0 |
| Hide from the editor | Escape |

## Build from source

On macOS, install Rust, Node.js, and Xcode Command Line Tools.

```sh
git clone https://github.com/TheKelvinPerez/phantompad.git
cd phantompad
npm ci
npm test
npm run check
npm start
```

Build a macOS application bundle with `npm run package:mac`. The app is written to
`src-tauri/target/release/bundle/macos/`.

## AeroSpace and platform support

On macOS, PhantomPad uses a nonactivating AppKit panel via Tauri's NSPanel
integration. The panel joins Spaces and exposes an accessibility subrole that
AeroSpace leaves outside its layout. Windows and Linux use a standard
always-on-top window and have not been validated.

## Your files and preferences

Notes stay in the files you choose. Open existing notes where they already live.
Unsaved notes remain in memory. The Tauri build stores window geometry and
appearance preferences in its own local storage.

Song steps and times are kept in the same local storage, never in your notes. They
follow a note when you rename or move it inside PhantomPad. The timer pauses when
you leave the song, quit, or put your Mac to sleep.

iCloud backup is optional and off by default. Turn it on from the Notes menu
under iCloud backup. PhantomPad copies your notes into the PhantomPad folder in
iCloud Drive and uses that folder from then on. Turning it off copies them back.
Nothing is deleted either way, and it needs no Apple developer account or
entitlements. Notes that iCloud has moved off your Mac show up in the list and
download when you open them.

PhantomPad has no account requirement, telemetry, or automatic update service.
Update by installing a newer release.

## Contributing

Bug reports and focused improvements are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md)
for the development checks and what to include in a report.

## License and attribution

[MIT](LICENSE). Includes adapted editor and file-handling code from GhostPad,
whose application identifies yahitscara as its author and declares the MIT
license. The original attribution is retained in the license. The macOS overlay
bridge and additional file safety behavior are maintained as part of PhantomPad.
