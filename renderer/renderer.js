// PhantomPad renderer
//
// State
let currentFilePath = null;
let autoSaveInterval = null;
let hasUnsavedChanges = false;
let isDarkMode = false;
let userOpacity = 0.85; // what the slider says
let dimWhenUnfocused = true;
let isWindowFocused = document.hasFocus();
let pendingSave = null;
let changingFile = false;
let isPreview = false;
let previewRender = 0;
let libraryLoad = 0;
let editorScroll = 0;

// DOM
const library = document.getElementById('library');
const allNotesBtn = document.getElementById('all-notes-btn');
const folderBtn = document.getElementById('folder-btn');
const noteList = document.getElementById('note-list');
const libraryFolder = document.getElementById('library-folder');
const libraryMessage = document.getElementById('library-message');
const viewSwitch = document.getElementById('view-switch');
const statusBar = document.getElementById('status-bar');
const editor = document.getElementById('editor');
const preview = document.getElementById('preview');
const editModeBtn = document.getElementById('edit-mode-btn');
const previewModeBtn = document.getElementById('preview-mode-btn');
const opacitySlider = document.getElementById('opacity-slider');
const opacityValue = document.getElementById('opacity-value');
const dimToggle = document.getElementById('dim-toggle');
const newBtn = document.getElementById('new-btn');
const openBtn = document.getElementById('open-btn');
const saveBtn = document.getElementById('save-btn');
const themeToggleBtn = document.getElementById('theme-toggle-btn');
const themeIcon = document.getElementById('theme-icon');
const themeLabel = document.getElementById('theme-label');
const menuBtn = document.getElementById('menu-btn');
const dropdownMenu = document.getElementById('dropdown-menu');
const minimizeBtn = document.getElementById('minimize-btn');
const hideBtn = document.getElementById('hide-btn');
const statusFile = document.getElementById('status-file');
const statusMeta = document.getElementById('status-meta');

const AUTO_SAVE_MS = 2000;
const DIM_OPACITY = 0.25;

// ---------------------------------------------------------------------------
// Appearance
// ---------------------------------------------------------------------------

function updateBackgroundColor() {
  const opacity = dimWhenUnfocused && !isWindowFocused ? DIM_OPACITY : userOpacity;
  const app = document.getElementById('app');
  if (isDarkMode) {
    app.style.background = `rgba(24, 24, 28, ${opacity})`;
  } else {
    app.style.background = `rgba(255, 255, 255, ${opacity})`;
  }
}

function initTheme() {
  const savedTheme = localStorage.getItem('theme');
  if (savedTheme === 'dark') {
    isDarkMode = true;
    document.body.classList.add('dark-mode');
    themeIcon.textContent = '🌙';
    themeLabel.textContent = 'Light Mode';
  }

  const savedOpacity = localStorage.getItem('opacity');
  if (savedOpacity !== null) {
    opacitySlider.value = savedOpacity;
  }
  userOpacity = opacitySlider.value / 100;
  opacityValue.textContent = `${opacitySlider.value}%`;

  const savedDim = localStorage.getItem('dimWhenUnfocused');
  if (savedDim !== null) {
    dimWhenUnfocused = savedDim === 'true';
    dimToggle.checked = dimWhenUnfocused;
  }

  updateBackgroundColor();
}

themeToggleBtn.addEventListener('click', () => {
  isDarkMode = !isDarkMode;
  document.body.classList.toggle('dark-mode');
  themeIcon.textContent = isDarkMode ? '🌙' : '☀️';
  themeLabel.textContent = isDarkMode ? 'Light Mode' : 'Dark Mode';
  localStorage.setItem('theme', isDarkMode ? 'dark' : 'light');
  updateBackgroundColor();
  dropdownMenu.classList.remove('show');
});

opacitySlider.addEventListener('input', (e) => {
  userOpacity = e.target.value / 100;
  opacityValue.textContent = `${e.target.value}%`;
  localStorage.setItem('opacity', e.target.value);
  updateBackgroundColor();
});

dimToggle.addEventListener('change', (e) => {
  dimWhenUnfocused = e.target.checked;
  localStorage.setItem('dimWhenUnfocused', dimWhenUnfocused);
  updateBackgroundColor();
});

// Dim when the pad loses key-window status: it sits quietly over your work
// instead of shouting. It brightens the moment you click back into it.
window.addEventListener('focus', () => {
  isWindowFocused = true;
  updateBackgroundColor();
});
window.addEventListener('blur', () => {
  isWindowFocused = false;
  updateBackgroundColor();
});

// ---------------------------------------------------------------------------
// Status bar
// ---------------------------------------------------------------------------

function fileName(filePath) {
  if (!filePath) return 'Untitled';
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1];
}

function updateStatus() {
  statusFile.textContent = hasUnsavedChanges ? `${fileName(currentFilePath)} •` : fileName(currentFilePath);
  const text = editor.value;
  if (isPreview) void refreshPreview();
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const lines = text ? text.split('\n').length : 0;
  statusMeta.textContent = `${words} words · ${lines} lines`;
}

async function refreshPreview() {
  const render = ++previewRender;
  if (!editor.value.trim()) {
    preview.textContent = 'Start writing in Edit to see a preview.';
    return;
  }
  try {
    const html = await window.padAPI.renderMarkdown(editor.value);
    if (render === previewRender) preview.innerHTML = html;
  } catch {
    if (render === previewRender) preview.textContent = 'Could not render this note.';
  }
}

editModeBtn.addEventListener('click', () => {
  if (!isPreview) return;
  isPreview = false;
  preview.hidden = true;
  editor.hidden = false;
  previewModeBtn.setAttribute('aria-pressed', 'false');
  editModeBtn.setAttribute('aria-pressed', 'true');
  editor.focus({ preventScroll: true });
  editor.scrollTop = editorScroll;
});

previewModeBtn.addEventListener('click', async () => {
  if (isPreview) return;
  isPreview = true;
  editorScroll = editor.scrollTop;
  editor.hidden = true;
  preview.hidden = false;
  previewModeBtn.setAttribute('aria-pressed', 'true');
  editModeBtn.setAttribute('aria-pressed', 'false');
  await refreshPreview();
});

preview.addEventListener('click', async event => {
  const link = event.target.closest('a[href]');
  if (!link) return;
  event.preventDefault();
  try {
    await window.padAPI.openLink(link.getAttribute('href'));
  } catch (error) {
    await window.padAPI.showError(`Could not open the link: ${error.message ?? error}`);
  }
});

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

editor.addEventListener('input', () => {
  hasUnsavedChanges = true;
  updateStatus();
});

async function confirmReplace() {
  if (pendingSave) await pendingSave;
  if (!hasUnsavedChanges) return true;
  const choice = await window.padAPI.confirmUnsaved();
  if (choice === 'discard') return true;
  if (choice === 'save') return await saveFile() && !hasUnsavedChanges;
  return false;
}

async function refreshLibrary() {
  const load = ++libraryLoad;
  noteList.replaceChildren();
  libraryMessage.textContent = 'Loading notes…';
  libraryFolder.textContent = '';
  try {
    const { folder, notes } = await window.padAPI.listNotes();
    if (load !== libraryLoad) return;
    libraryFolder.textContent = folder;
    for (const path of notes) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'library-button note-row';
      button.textContent = path;
      button.addEventListener('click', () => openFile(() => window.padAPI.openNote(path)));
      item.append(button);
      noteList.append(item);
    }
    libraryMessage.textContent = notes.length ? '' : 'No notes in this folder yet.';
  } catch (error) {
    if (load !== libraryLoad) return;
    libraryMessage.textContent = `Could not load notes: ${error.message ?? error}`;
  }
}

function showLibrary(show) {
  library.hidden = !show;
  saveBtn.disabled = show;
  allNotesBtn.hidden = viewSwitch.hidden = statusBar.hidden = show;
  editor.hidden = show || isPreview;
  preview.hidden = show || !isPreview;
  if (!show) (isPreview ? preview : editor).focus();
}

async function openFile(pickFile = window.padAPI.openFile) {
  if (changingFile) return;
  changingFile = true;
  try {
    if (!await confirmReplace()) return;
    const result = await pickFile();
    if (result) {
      editor.value = result.content;
      editorScroll = preview.scrollTop = 0;
      currentFilePath = result.filePath;
      hasUnsavedChanges = false;
      startAutoSave();
      showLibrary(false);
      updateStatus();
    }
  } catch (error) {
    await window.padAPI.showError(`Could not open the file: ${error.message ?? error}`);
  } finally {
    changingFile = false;
    dropdownMenu.classList.remove('show');
  }
}

function saveFile() {
  if (pendingSave) return pendingSave;
  const content = editor.value;
  pendingSave = (async () => {
    try {
      const filePath = await window.padAPI.saveFile(currentFilePath, content);
      if (!filePath) return false;
      currentFilePath = filePath;
      hasUnsavedChanges = editor.value !== content;
      startAutoSave();
      updateStatus();
      return true;
    } catch (error) {
      stopAutoSave();
      await window.padAPI.showError(`Could not save the file: ${error.message ?? error}. Your changes are still in the editor. Try Save again.`);
      return false;
    } finally {
      pendingSave = null;
    }
  })();
  return pendingSave;
}

async function newFile() {
  if (changingFile) return;
  changingFile = true;
  try {
    if (!await confirmReplace()) return;
    editor.value = '';
    editorScroll = preview.scrollTop = 0;
    currentFilePath = null;
    hasUnsavedChanges = false;
    stopAutoSave();
    updateStatus();
    showLibrary(false);
    if (isPreview) editModeBtn.click();
  } finally {
    changingFile = false;
    dropdownMenu.classList.remove('show');
  }
}

function startAutoSave() {
  stopAutoSave();
  if (currentFilePath) {
    autoSaveInterval = setInterval(async () => {
      if (hasUnsavedChanges && !changingFile) await saveFile();
    }, AUTO_SAVE_MS);
  }
}

function stopAutoSave() {
  if (autoSaveInterval) {
    clearInterval(autoSaveInterval);
    autoSaveInterval = null;
  }
}

openBtn.addEventListener('click', () => openFile());
document.getElementById('library-open-btn').addEventListener('click', () => openFile());
document.getElementById('library-new-btn').addEventListener('click', newFile);
allNotesBtn.addEventListener('click', async () => {
  if (changingFile) return;
  changingFile = true;
  try {
    if (!await confirmReplace()) return;
    editor.value = '';
    currentFilePath = null;
    hasUnsavedChanges = false;
    stopAutoSave();
    showLibrary(true);
    document.getElementById('library-new-btn').focus();
    await refreshLibrary();
  } finally {
    changingFile = false;
  }
});
folderBtn.addEventListener('click', async () => {
  if (changingFile) return;
  changingFile = true;
  try {
    await window.padAPI.chooseNotesFolder();
    await refreshLibrary();
  } catch (error) {
    await window.padAPI.showError(`Could not choose the folder: ${error.message ?? error}`);
  } finally {
    changingFile = false;
  }
});
saveBtn.addEventListener('click', async () => {
  if (library.hidden && !changingFile) await saveFile();
  dropdownMenu.classList.remove('show');
});
newBtn.addEventListener('click', newFile);

// ---------------------------------------------------------------------------
// Menu and window controls
// ---------------------------------------------------------------------------

menuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  dropdownMenu.classList.toggle('show');
});

document.addEventListener('click', (e) => {
  if (!dropdownMenu.contains(e.target) && e.target !== menuBtn) {
    dropdownMenu.classList.remove('show');
  }
});

minimizeBtn.addEventListener('click', () => {
  window.padAPI.minimizeWindow();
});

hideBtn.addEventListener('click', () => {
  window.padAPI.hideWindow();
});

// ---------------------------------------------------------------------------
// Keyboard shortcuts
// ---------------------------------------------------------------------------

editor.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
  e.preventDefault();
  // The webview's editing command preserves selection replacement and undo history.
  if (!e.shiftKey) {
    document.execCommand('insertText', false, '\t');
    return;
  }
  const { value, selectionStart: start, selectionEnd: end, selectionDirection: direction } = editor;
  const lineStart = start === 0 ? 0 : value.lastIndexOf('\n', start - 1) + 1;
  const lastSelected = end > start ? end - 1 : end;
  const nextBreak = value.indexOf('\n', lastSelected);
  const lineEnd = nextBreak === -1 ? value.length : nextBreak;
  let removed = 0;
  let firstRemoved = 0;
  const replacement = value.slice(lineStart, lineEnd).split('\n').map((line, index) => {
    const indent = line.match(/^(\t| {1,4})/);
    const count = indent ? indent[0].length : 0;
    if (index === 0) firstRemoved = count;
    removed += count;
    return line.slice(count);
  }).join('\n');
  if (!removed) return;
  editor.setSelectionRange(lineStart, lineEnd);
  document.execCommand('insertText', false, replacement);
  editor.setSelectionRange(Math.max(lineStart, start - firstRemoved), Math.max(lineStart, end - removed), direction);

});

document.addEventListener('keydown', async (e) => {
  // Cmd+O / Ctrl+O - Open
  if ((e.metaKey || e.ctrlKey) && e.key === 'o') {
    e.preventDefault();
    await openFile();
  }
  // Cmd+S / Ctrl+S - Save
  if ((e.metaKey || e.ctrlKey) && e.key === 's') {
    e.preventDefault();
    if (library.hidden && !changingFile) await saveFile();
  }
  // Cmd+N / Ctrl+N - New
  if ((e.metaKey || e.ctrlKey) && e.key === 'n') {
    e.preventDefault();
    await newFile();
  }
  // Cmd+Q / Ctrl+Q - Quit with guard
  if ((e.metaKey || e.ctrlKey) && e.key === 'q') {
    e.preventDefault();
    await requestQuit();
  }
  // Esc - hide the pad
  if (e.key === 'Escape') {
    window.padAPI.hideWindow();
  }
});

// ---------------------------------------------------------------------------
// Quit guard handshake
// ---------------------------------------------------------------------------

async function requestQuit() {
  if (changingFile) return;
  changingFile = true;
  try {
    if (await confirmReplace()) await window.padAPI.quitApp();
  } finally {
    changingFile = false;
  }
}

window.padAPI.onQuitRequest(requestQuit);

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------

initTheme();
updateStatus();
void refreshLibrary();
