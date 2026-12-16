# PhantomPad

Transparent Markdown notepad using Tauri and a macOS NSPanel.

- `npm ci` installs the pinned Tauri CLI. Rust dependencies are locked in `src-tauri/Cargo.lock`.
- `npm test` runs the editor and file workflow tests.
- `npm run check` checks JavaScript syntax and Rust formatting.
- `npm start` launches the app. macOS requires Rust and Xcode Command Line Tools.
- Default toggle: Control+Option+Shift+P. Avoid Space shortcuts used by other apps.
- Preserve unsaved-note guards and serialized saves when changing file handling.
- The macOS panel must remain outside AeroSpace management. Verify absence from
  `aerospace list-windows --all`, keyboard input without activation, and visible
  bounds across workspace switches when changing native window behavior.
- Keep notes, user preferences, credentials, build output, and node_modules out of Git.
- `npm run package:mac` builds a local macOS app bundle. Keep packaging outputs out of Git.
- Public Developer ID signing, notarization, and native fullscreen validation are unfinished.
