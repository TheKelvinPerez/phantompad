const { invoke } = window.__TAURI__.core;

window.padAPI = {
  openFile: () => invoke('open_file'),
  saveFile: (filePath, content) => invoke('save_file', { filePath, content }),
  confirmUnsaved: () => invoke('confirm_unsaved'),
  showError: message => invoke('show_error', { message }),
  renderMarkdown: source => invoke('render_markdown', { source }),
  openLink: url => invoke('open_link', { url }),
  minimizeWindow: () => invoke('minimize_window'),
  hideWindow: () => invoke('hide_window'),
  quitApp: () => invoke('exit_app'),
  onQuitRequest: handler => window.__TAURI__.event.listen('request-quit', handler)
};
