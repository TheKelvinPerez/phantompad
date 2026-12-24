const { invoke } = window.__TAURI__.core;

window.padAPI = {
  listNotes: archived => invoke('list_notes', { archived }),
  icloudStatus: () => invoke('icloud_status'),
  setIcloud: enabled => invoke('set_icloud', { enabled }),
  createNote: (folder, name) => invoke('create_note', { folder, name }),
  createFolder: name => invoke('create_folder', { name }),
  renameFolder: (name, newName) => invoke('rename_folder', { name, newName }),
  setFolderArchived: (name, archived) => invoke('set_folder_archived', { name, archived }),
  moveNote: (relativePath, folder) => invoke('move_note', { relativePath, folder }),
  renameNote: (relativePath, newName) => invoke('rename_note', { relativePath, newName }),
  setArchived: (relativePath, archived) => invoke('set_archived', { relativePath, archived }),
  chooseNotesFolder: () => invoke('choose_notes_folder'),
  openNote: relativePath => invoke('open_note', { relativePath }),
  openFile: () => invoke('open_file'),
  readNote: filePath => invoke('read_note', { filePath }),
  saveBeside: (filePath, label, content) => invoke('save_beside', { filePath, label, content }),
  saveFile: (filePath, content, suggestedName, destination, expected) =>
    invoke('save_file', { filePath, content, suggestedName, destination, expected }),
  confirmUnsaved: () => invoke('confirm_unsaved'),
  showError: message => invoke('show_error', { message }),
  renderMarkdown: source => invoke('render_markdown', { source }),
  openLink: url => invoke('open_link', { url }),
  setZoom: scale => invoke('set_zoom', { scale }),
  minimizeWindow: () => invoke('minimize_window'),
  hideWindow: () => invoke('hide_window'),
  awakeTime: () => invoke('awake_time'),
  setQuietArea: (top, bottom) => invoke('set_quiet_area', { top, bottom }),
  focusPad: () => invoke('focus_pad'),
  quitApp: () => invoke('exit_app'),
  startDragging: () => window.__TAURI__.window.getCurrentWindow().startDragging(),
  onQuitRequest: handler => window.__TAURI__.event.listen('request-quit', handler)
};
