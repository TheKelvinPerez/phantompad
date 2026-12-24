// PhantomPad renderer
//
// State
let currentFilePath = null;
let currentFileId = null;
let autoSaveInterval = null;
let hasUnsavedChanges = false;
let isDarkMode = false;
let userOpacity = 0.85; // what the slider says
let zoom = 100;
let dimWhenUnfocused = true;
let isWindowFocused = document.hasFocus();
let pendingSave = null;
let changingFile = false;
// What the open note's file held when PhantomPad last read or wrote it.
let diskContent = null;
let outsideChange = null;
let resolvingChange = false;
let isPreview = false;
let musicEnabled = false;
let musicView = '';
let sectionIndex = 0;
let cueIndex = 0;
let commandIndex = 0;
let previewRender = 0;
let libraryLoad = 0;
let editorScroll = 0;

// DOM
const library = document.getElementById('library');
const allNotesBtn = document.getElementById('all-notes-btn');
const folderBtn = document.getElementById('folder-btn');
const notesMenu = document.getElementById('notes-menu');
const noteMenu = document.getElementById('note-menu');
const noteMenuAction = document.getElementById('note-menu-action');
const noteMenuRename = document.getElementById('note-menu-rename');
const noteMenuMove = document.getElementById('note-menu-move');
const libraryActions = document.getElementById('library-actions');
const noteList = document.getElementById('note-list');
const search = document.getElementById('note-search');
const folderFilters = document.getElementById('folder-filters');
let libraryNotes = [];
let libraryView = 'notes';
let activeFolder = '';
let visibleNotes = [];
let libraryError = '';
let libraryFolders = [];
const externalNote = document.getElementById('external-note');
const saveSheet = document.getElementById('save-sheet');
const libraryMessage = document.getElementById('library-message');
const viewSwitch = document.getElementById('view-switch');
const statusBar = document.getElementById('status-bar');
const editor = document.getElementById('editor');
const preview = document.getElementById('preview');
const editModeBtn = document.getElementById('edit-mode-btn');
const previewModeBtn = document.getElementById('preview-mode-btn');
const musicToggle = document.getElementById('music-toggle');
const songModeBtn = document.getElementById('song-mode-btn');
const cueModeBtn = document.getElementById('cue-mode-btn');
const musicReader = document.getElementById('music-reader');
const songSections = document.getElementById('song-sections');
const songLyrics = document.getElementById('song-lyrics');
const cueActions = document.getElementById('cue-actions');
const cueBack = document.getElementById('cue-back');
const cueNext = document.getElementById('cue-next');
const lyricCommands = document.getElementById('lyric-commands');
const lyricLabels = [
  'Verse', 'Pre-Chorus', 'Chorus', 'Hook', 'Bridge', 'Intro', 'Outro', 'Archive'
];
const opacitySlider = document.getElementById('opacity-slider');
const opacityValue = document.getElementById('opacity-value');
const dimToggle = document.getElementById('dim-toggle');
const zoomOut = document.getElementById('zoom-out');
const zoomIn = document.getElementById('zoom-in');
const zoomValue = document.getElementById('zoom-value');
const newBtn = document.getElementById('new-btn');
const openBtn = document.getElementById('open-btn');
const saveBtn = document.getElementById('save-btn');
const opacityFill = document.getElementById('opacity-fill');
const themeSelect = document.getElementById('theme-select');
const saveFolder = document.getElementById('save-folder');
const macTheme = window.matchMedia?.('(prefers-color-scheme: dark)');
const menuBtn = document.getElementById('menu-btn');
const dropdownMenu = document.getElementById('dropdown-menu');
const minimizeBtn = document.getElementById('minimize-btn');
const hideBtn = document.getElementById('hide-btn');
const statusFile = document.getElementById('status-file');
const statusMeta = document.getElementById('status-meta');

const NEW_FOLDER = '__new-folder__';
const AUTO_SAVE_MS = 2000;
const DIM_OPACITY = 0.25;
const ZOOM_LEVELS = [80, 90, 100, 110, 125, 150, 175, 200];

// ---------------------------------------------------------------------------
// Custom select
// ---------------------------------------------------------------------------

// Replaces the native <select> with a themed menu. `root.value` and
// `root.setOptions([{ value, label }])` mimic the native API.
function makeSelect(root, onChange = () => {}) {
  const trigger = document.createElement('button');
  const label = document.createElement('span');
  const menu = document.createElement('div');
  let items = [];
  let value = '';
  trigger.type = 'button';
  trigger.className = 'select-trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  menu.className = 'select-menu';
  menu.setAttribute('role', 'listbox');
  trigger.append(label);
  root.append(trigger);
  root.append(menu);

  function close(refocus = false) {
    root.classList.remove('open');
    trigger.setAttribute('aria-expanded', 'false');
    if (refocus) trigger.focus();
  }

  function open() {
    root.classList.add('open');
    trigger.setAttribute('aria-expanded', 'true');
    const box = trigger.getBoundingClientRect();
    const height = Math.min(menu.scrollHeight, 220);
    const fitsBelow = window.innerHeight - box.bottom >= height + 16;
    menu.style.right = `${window.innerWidth - box.right}px`;
    menu.style.minWidth = `${box.width}px`;
    menu.style.top = `${fitsBelow ? box.bottom + 6 : box.top - height - 6}px`;
    const chosen = items.find(item => item.value === value) ?? items[0];
    chosen?.button.focus();
  }

  function choose(next) {
    value = next;
    label.textContent = items.find(item => item.value === next)?.label ?? '';
    for (const item of items) {
      item.button.setAttribute('aria-selected', String(item.value === next));
    }
  }

  Object.defineProperty(root, 'value', { get: () => value, set: choose });
  root.setOptions = options => {
    items = options.map(({ value: optionValue, label: text }) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'select-option';
      button.setAttribute('role', 'option');
      button.textContent = text;
      button.addEventListener('click', () => {
        choose(optionValue);
        close(true);
        onChange(optionValue);
      });
      return { value: optionValue, label: text, button };
    });
    menu.replaceChildren();
    for (const item of items) menu.append(item.button);
    choose(items.some(item => item.value === value) ? value : items[0]?.value ?? '');
  };

  trigger.addEventListener('click', () => {
    if (root.classList.contains('open')) close();
    else open();
  });
  root.addEventListener('keydown', event => {
    const isOpen = root.classList.contains('open');
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) return open();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const at = items.findIndex(item => item.button === document.activeElement);
      items[(at + step + items.length) % items.length].button.focus();
    }
  });
  document.addEventListener('click', event => {
    if (!root.contains(event.target)) close();
  });
}

// ---------------------------------------------------------------------------
// Appearance
// ---------------------------------------------------------------------------

function showOpacity() {
  const { value, min, max } = opacitySlider;
  const share = (value - min) / (max - min);
  opacityValue.textContent = `${value}%`;
  opacityFill.style.width = `calc(10px + (100% - 20px) * ${share})`;
}

makeSelect(themeSelect, next => {
  localStorage.setItem('theme', next);
  applyTheme();
});
themeSelect.setOptions([
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'Match Mac' }
]);
const saveNewFolderField = document.getElementById('save-new-folder-field');
const saveNewFolderInput = document.getElementById('save-new-folder-input');
makeSelect(saveFolder, value => {
  saveNewFolderField.hidden = value !== NEW_FOLDER;
  if (value === NEW_FOLDER) saveNewFolderInput.focus();
});

function updateBackgroundColor() {
  const opacity = dimWhenUnfocused && !isWindowFocused ? DIM_OPACITY : userOpacity;
  const app = document.getElementById('app');
  if (isDarkMode) {
    app.style.background = `rgba(30, 29, 38, ${opacity})`;
  } else {
    app.style.background = `rgba(250, 248, 253, ${opacity})`;
  }
}

function applyTheme() {
  isDarkMode = themeSelect.value === 'dark'
    || (themeSelect.value === 'system' && macTheme?.matches);
  document.body.classList.toggle('dark-mode', isDarkMode);
  updateBackgroundColor();
}

function setZoom(next) {
  zoom = next;
  zoomValue.textContent = `${zoom}%`;
  zoomOut.disabled = zoom === ZOOM_LEVELS[0];
  zoomIn.disabled = zoom === ZOOM_LEVELS.at(-1);
  localStorage.setItem('zoom', zoom);
  // Viewport units shrink as the page zooms, so styles scale them back up.
  document.body.style.setProperty('--zoom', zoom / 100);
  void window.padAPI.setZoom(zoom / 100);
}

function stepZoom(direction) {
  setZoom(ZOOM_LEVELS[ZOOM_LEVELS.indexOf(zoom) + direction] ?? zoom);
}

zoomOut.addEventListener('click', () => stepZoom(-1));
zoomIn.addEventListener('click', () => stepZoom(1));

function initTheme() {
  const savedZoom = Number(localStorage.getItem('zoom'));
  if (ZOOM_LEVELS.includes(savedZoom)) setZoom(savedZoom);
  themeSelect.value = localStorage.getItem('theme') || 'dark';
  const savedOpacity = localStorage.getItem('opacity');
  if (savedOpacity !== null) opacitySlider.value = savedOpacity;
  userOpacity = opacitySlider.value / 100;
  showOpacity();
  const savedDim = localStorage.getItem('dimWhenUnfocused');
  if (savedDim !== null) dimToggle.checked = savedDim === 'true';
  dimWhenUnfocused = dimToggle.checked;
  applyTheme();
}

macTheme?.addEventListener('change', applyTheme);

opacitySlider.addEventListener('input', (e) => {
  userOpacity = e.target.value / 100;
  showOpacity();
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
  if (hasUnsavedChanges) {
    statusFile.textContent = currentFilePath ? 'Unsaved changes •' : 'Unsaved note •';
  } else {
    statusFile.textContent = currentFilePath ? '● Saved' : 'New note';
  }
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
  if (!isPreview && !musicView) return;
  musicView = '';
  syncMusicControls();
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
  if (musicView) editModeBtn.click();
  lyricCommands.hidden = true;
  isPreview = true;
  editorScroll = editor.scrollTop;
  editor.hidden = true;
  preview.hidden = false;
  previewModeBtn.setAttribute('aria-pressed', 'true');
  editModeBtn.setAttribute('aria-pressed', 'false');
  await refreshPreview();
});

function musicPreference(path, fileId) {
  if (!path) return false;
  const pathKey = `music-mode:${path}`;
  const saved = localStorage.getItem(pathKey);
  if (fileId) {
    const idKey = `music-mode-id:${fileId}`;
    const byId = localStorage.getItem(idKey);
    if (saved !== null) {
      if (byId === null) localStorage.setItem(idKey, saved);
      localStorage.removeItem(pathKey);
    }
    if (byId !== null) return byId === 'true';
  }
  if (saved !== null) return saved === 'true';
  return path.split(/[\\/]/).slice(0, -1).some(folder => folder.toLowerCase() === 'songs');
}

function migrateRelocatedMusicPreference({ previousPath, filePath, fileId }) {
  const previousKey = `music-mode:${previousPath}`;
  const saved = localStorage.getItem(previousKey);
  if (saved === null) return;
  const key = fileId ? `music-mode-id:${fileId}` : `music-mode:${filePath}`;
  if (key === previousKey) return;
  if (localStorage.getItem(key) === null) localStorage.setItem(key, saved);
  localStorage.removeItem(previousKey);
}

function syncMusicControls() {
  musicToggle.hidden = !library.hidden;
  musicToggle.textContent = musicEnabled ? 'Disable Music Mode' : 'Enable Music Mode';
  musicToggle.setAttribute('aria-pressed', String(musicEnabled));
  previewModeBtn.hidden = musicEnabled;
  songModeBtn.hidden = cueModeBtn.hidden = !musicEnabled;
  songModeBtn.setAttribute('aria-pressed', String(musicView === 'sheet'));
  cueModeBtn.setAttribute('aria-pressed', String(musicView === 'cue'));
  musicReader.hidden = !musicView;
  editor.classList[musicEnabled ? 'add' : 'remove']('lyric-editor');
}

function readLyricSections() {
  const sections = [{ name: 'Lyrics', lines: [] }];
  let fence = '';
  let inArchive = false;
  let hasArchive = false;
  for (const line of editor.value.split(/\r?\n/)) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (!fence && marker) fence = marker[1];
    else if (marker && marker[1].startsWith(fence) && !marker[2].trim()) {
      fence = '';
    } else if (!fence) {
      const heading = line.match(/^ {0,3}(#{2,6}) +(.+?) *#* *$/);
      const label = line.match(/^\[([\w -]+)\] *$/)?.[1];
      if (heading || label && lyricLabels.some(name =>
        new RegExp(`^${name}(?: \\d+)?$`, 'i').test(label))) {
        // Pasted Markdown can contain headings at any level. Bracket labels
        // still let a draft resume lyrics after its Archive.
        if (inArchive && heading) continue;
        const name = heading?.[2] ?? label;
        inArchive = /^archive(?: \d+)?$/i.test(name);
        if (inArchive) hasArchive = true;
        else sections.push({ name, lines: [] });
        continue;
      }
    }
    if (!inArchive) sections.at(-1).lines.push(line);
  }
  if ((sections.length > 1 || hasArchive) && !sections[0].lines.join('').trim()) {
    sections.shift();
  }
  return sections;
}

function renderMusic() {
  const sections = readLyricSections();
  songSections.replaceChildren();
  songLyrics.replaceChildren();
  cueActions.hidden = musicView !== 'cue' || !sections.length;
  if (!sections.length) {
    songLyrics.textContent = 'Add lyrics outside Archive in Write.';
    return;
  }
  sectionIndex = Math.min(sectionIndex, sections.length - 1);
  const blocks = [];
  for (const [index, section] of sections.entries()) {
    const jump = document.createElement('button');
    jump.textContent = section.name;
    jump.setAttribute('aria-pressed', String(index === sectionIndex));
    jump.addEventListener('click', () => {
      sectionIndex = index;
      cueIndex = 0;
      if (musicView === 'cue') {
        renderMusic();
        songSections.children[index]?.focus({ preventScroll: true });
      } else {
        for (const [i, button] of Array.from(songSections.children).entries()) {
          button.setAttribute('aria-pressed', String(i === sectionIndex));
        }
        songLyrics.scrollTop = blocks[index].offsetTop;
      }
    });
    songSections.append(jump);
    if (musicView === 'sheet') {
      const block = document.createElement('section');
      const title = document.createElement('h2');
      title.textContent = section.name;
      const lyrics = document.createElement('p');
      lyrics.textContent = section.lines.join('\n');
      block.append(title, lyrics);
      songLyrics.append(block);
      blocks.push(block);
    }
  }
  if (musicView !== 'cue') return;
  const lines = sections[sectionIndex].lines.filter(line => line.trim());
  cueIndex = Math.min(cueIndex, Math.max(0, lines.length - 1));
  const title = document.createElement('h2');
  title.textContent = lines.length
    ? `${sections[sectionIndex].name} · line ${cueIndex + 1} of ${lines.length}`
    : sections[sectionIndex].name;
  songLyrics.append(title);
  for (const offset of [-1, 0, 1]) {
    const line = lines[cueIndex + offset];
    if (offset && !line) continue;
    const lyric = document.createElement('p');
    lyric.classList.add(offset ? 'cue-context' : 'cue-current');
    lyric.textContent = line ?? 'Write lyrics to start cueing.';
    songLyrics.append(lyric);
  }
  const next = sections[sectionIndex + 1];
  if (next) {
    const upcoming = document.createElement('small');
    upcoming.textContent = `Up next · ${next.name}`;
    songLyrics.append(upcoming);
  }
  cueBack.disabled = cueIndex === 0 && sectionIndex === 0;
  cueNext.disabled = cueIndex >= lines.length - 1 && !next;
}

function stepCue(direction) {
  const sections = readLyricSections();
  if (!sections.length) return;
  const count = index => sections[index].lines.filter(line => line.trim()).length;
  const target = cueIndex + direction;
  if (target >= 0 && target < count(sectionIndex)) cueIndex = target;
  else if (sections[sectionIndex + direction]) {
    sectionIndex += direction;
    cueIndex = direction > 0 ? 0 : Math.max(0, count(sectionIndex) - 1);
  }
  renderMusic();
}

function openMusicView(view) {
  if (!musicView) editorScroll = editor.scrollTop;
  musicView = view;
  isPreview = false;
  editor.hidden = preview.hidden = lyricCommands.hidden = true;
  editModeBtn.setAttribute('aria-pressed', 'false');
  previewModeBtn.setAttribute('aria-pressed', 'false');
  syncMusicControls();
  cueActions.hidden = view !== 'cue';
  renderMusic();
  songLyrics.scrollTop = 0;
  if (view === 'sheet') songLyrics.focus();
}

musicToggle.addEventListener('click', () => {
  if (!library.hidden) return;
  musicEnabled = !musicEnabled;
  if (currentFilePath) {
    const key = currentFileId ? `music-mode-id:${currentFileId}` : `music-mode:${currentFilePath}`;
    localStorage.setItem(key, String(musicEnabled));
  }
  if (isPreview || musicView) editModeBtn.click();
  lyricCommands.hidden = true;
  syncMusicControls();
  dropdownMenu.classList.remove('show');
  menuBtn.setAttribute('aria-expanded', 'false');
  editor.focus();
});
songModeBtn.addEventListener('click', () => openMusicView('sheet'));
cueModeBtn.addEventListener('click', () => openMusicView('cue'));
cueBack.addEventListener('click', () => stepCue(-1));
cueNext.addEventListener('click', () => stepCue(1));
function lyricCommandMatch() {
  const caret = editor.selectionStart;
  const start = caret ? editor.value.lastIndexOf('\n', caret - 1) + 1 : 0;
  const command = editor.value.slice(start, caret).match(/^\/([a-z\d -]*)$/i);
  if (caret !== editor.selectionEnd || !command || /[^\s]/.test(
    editor.value.slice(caret).split('\n', 1)[0]
  )) return null;
  return { start, caret, labels: lyricHeadings(command[1].trim().toLowerCase()) };
}

function lyricHeadings(query) {
  return lyricLabels.flatMap(label => {
    const name = label.toLowerCase();
    if (name.startsWith(query)) return label === 'Verse' ? nextVerse() : label;
    if (!query.startsWith(`${name} `)) return [];
    const detail = query.slice(name.length).trim();
    // Only a numbered Archive is still recognized as one and kept out of Cue.
    if (label === 'Archive' && !/^\d+$/.test(detail)) return [];
    return `${label} ${detail.replace(/(^|[ -])[a-z]/g, letter => letter.toUpperCase())}`;
  });
}

function nextVerse() {
  const numbers = readLyricSections().map(({ name }) => {
    const verse = name.match(/^verse(?: (\d+))?$/i);
    return verse ? Number(verse[1] ?? 1) : 0;
  });
  return `Verse ${Math.max(0, ...numbers) + 1}`;
}

function insertLyricHeading(label) {
  const match = lyricCommandMatch();
  if (!match) return;
  editor.focus();
  const lineBreak = editor.value.indexOf('\n', match.caret);
  const end = lineBreak < 0 ? editor.value.length : lineBreak + 1;
  editor.setSelectionRange(match.start, end);
  document.execCommand('insertText', false, `## ${label}\n`);
  lyricCommands.hidden = true;
}

function positionLyricCommands() {
  if (lyricCommands.hidden) return;
  // A textarea cannot expose a range rect. Mirror its wrapped text up to the caret.
  const editorRect = editor.getBoundingClientRect();
  const parentRect = lyricCommands.offsetParent.getBoundingClientRect();
  const computed = window.getComputedStyle(editor);
  const mirror = document.createElement('div');
  Object.assign(mirror.style, {
    position: 'fixed', visibility: 'hidden', pointerEvents: 'none',
    top: '0', left: '0', width: `${editor.clientWidth}px`,
    boxSizing: 'border-box', padding: computed.padding,
    whiteSpace: 'pre-wrap', overflowWrap: computed.overflowWrap,
    font: computed.font, lineHeight: computed.lineHeight,
    letterSpacing: computed.letterSpacing, tabSize: computed.tabSize
  });
  mirror.textContent = editor.value.slice(0, editor.selectionStart);
  const marker = document.createElement('span');
  Object.assign(marker.style, {
    display: 'inline-block', width: '0', height: computed.lineHeight, verticalAlign: 'top'
  });
  mirror.append(marker);
  document.body.append(mirror);
  const line = marker.getBoundingClientRect();
  mirror.remove();

  const bottom = editorRect.top + line.bottom - editor.scrollTop;
  if (bottom <= editorRect.top || bottom - line.height >= editorRect.bottom) {
    lyricCommands.hidden = true;
    return;
  }
  const gap = 4;
  const below = editorRect.bottom - bottom - gap;
  const above = bottom - line.height - editorRect.top - gap;
  const minHeight = lyricCommands.firstElementChild.offsetHeight + 12;
  const opensAbove = below < minHeight && above > below;
  lyricCommands.style.maxHeight = `${Math.max(0, opensAbove ? above : below)}px`;
  lyricCommands.style.left = `${editorRect.left - parentRect.left + parseFloat(computed.paddingLeft)}px`;
  lyricCommands.style.top = `${bottom - parentRect.top + (opensAbove
    ? -line.height - gap - lyricCommands.offsetHeight : gap)}px`;
  lyricCommands.children[commandIndex]?.scrollIntoView({ block: 'nearest' });
}

function showLyricCommands(reset) {
  const match = lyricCommandMatch();
  lyricCommands.hidden = !match?.labels.length;
  if (lyricCommands.hidden) return;
  if (reset) commandIndex = 0;
  lyricCommands.replaceChildren();
  for (const [index, label] of match.labels.entries()) {
    const button = document.createElement('button');
    button.textContent = label;
    button.classList.add('menu-button');
    button.setAttribute('aria-pressed', String(index === commandIndex));
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => insertLyricHeading(label));
    lyricCommands.append(button);
  }
  positionLyricCommands();
}

editor.addEventListener('scroll', positionLyricCommands);
window.addEventListener('resize', positionLyricCommands);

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
  if (musicEnabled) showLyricCommands(true);
});

async function confirmReplace(useNativeDialog = false) {
  if (pendingSave) await pendingSave;
  if (!hasUnsavedChanges) return true;
  const sheet = document.getElementById('unsaved-sheet');
  let choice;
  if (useNativeDialog || typeof sheet.showModal !== 'function') {
    choice = await window.padAPI.confirmUnsaved();
  } else {
    document.getElementById('unsaved-message').textContent = currentFilePath
      ? 'Save your latest changes before leaving this note.'
      : 'This note hasn’t been saved yet. If you leave now, what you wrote will be lost.';
    sheet.returnValue = '';
    choice = await new Promise(resolve => {
      sheet.addEventListener('close', () => resolve(sheet.returnValue), { once: true });
      sheet.showModal();
    });
  }
  if (choice === 'discard') return true;
  if (choice === 'save') {
    if (await saveFile()) return !hasUnsavedChanges;
    // The pad can be hidden when quitting, so say why it is still open.
    if (outsideChange && useNativeDialog) {
      await window.padAPI.showError(`${outsideChange.text} Open PhantomPad to choose what to keep.`);
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Changes made outside PhantomPad
// ---------------------------------------------------------------------------

// Loads outside changes when the pad comes back into use. Unsaved edits are
// left alone here, because saving them runs its own check.
async function refreshOpenNote() {
  const busy = () => changingFile || pendingSave || hasUnsavedChanges || resolvingChange;
  if (!currentFilePath || busy()) return;
  const path = currentFilePath;
  let latest;
  try {
    latest = await window.padAPI.readNote(path);
  } catch {
    return; // Saving reports a file that cannot be reached.
  }
  if (path !== currentFilePath || busy() || latest === diskContent) return;
  if (latest === null) {
    hasUnsavedChanges = true;
    updateStatus();
    showOutsideChange(null);
  } else {
    showDiskVersion(latest);
  }
}
window.addEventListener('focus', refreshOpenNote);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void refreshOpenNote();
});

function showDiskVersion(content) {
  const before = editor.value;
  const { selectionStart, selectionEnd, scrollTop } = editor;
  const lyricsScroll = songLyrics.scrollTop;
  editor.value = content;
  const after = editor.value;
  // Stay on the same words when the change is entirely above or below them.
  const keep = position => {
    if (after.startsWith(before.slice(0, position))) return position;
    const rest = before.slice(position);
    return after.endsWith(rest) ? after.length - rest.length : Math.min(position, after.length);
  };
  editor.setSelectionRange(keep(selectionStart), keep(selectionEnd));
  editor.scrollTop = scrollTop;
  diskContent = content;
  hasUnsavedChanges = false;
  lyricCommands.hidden = true;
  clearOutsideChange();
  updateStatus();
  if (musicView) {
    renderMusic();
    songLyrics.scrollTop = lyricsScroll;
  }
}

function clearOutsideChange() {
  outsideChange = null;
  document.getElementById('outside-change').hidden = true;
}

function showOutsideMessage(text, choices) {
  document.getElementById('outside-text').textContent = text;
  const actions = document.getElementById('outside-actions');
  actions.replaceChildren();
  for (const [index, [label, act]] of choices.entries()) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    if (index === 0) button.className = 'primary';
    button.addEventListener('click', act);
    actions.append(button);
  }
  document.getElementById('outside-change').hidden = false;
}

// Asks in the pad instead of a dialog, so typing is never interrupted.
function showOutsideChange(outside) {
  // Autosave keeps checking. Leave the buttons alone while nothing is new.
  if (outsideChange && outsideChange.outside === outside) return;
  const added = outside?.startsWith(diskContent) ? outside.slice(diskContent.length) : '';
  const text = outside === null
    ? 'This note was moved or deleted. Your writing is still here.'
    : added ? 'Something else added lines to this note while you were writing. Nothing is lost.'
      : 'Something else changed this note while you were writing. Nothing is lost. The version you don’t pick is saved as a second note.';
  outsideChange = { outside, text };
  const choose = keep => () => resolveOutsideChange(outside, keep);
  showOutsideMessage(text, outside === null ? [['Save as a new note', async () => {
      if (pendingSave) await pendingSave;
      await saveFile(true);
    }]]
    : added ? [
      ['Add them to mine', choose(() => {
        const gap = editor.value.endsWith('\n') || added.startsWith('\n') ? '' : '\n';
        const { selectionStart, selectionEnd, scrollTop } = editor;
        editor.value += gap + added;
        editor.setSelectionRange(selectionStart, selectionEnd);
        editor.scrollTop = scrollTop;
      })],
      ['Keep as two notes', choose(keepMine(outside))]
    ] : [
      ['Keep mine here', choose(keepMine(outside))],
      ['Use the other version', choose(async () => {
        const copy = await window.padAPI.saveBeside(currentFilePath, 'my edits', editor.value);
        showDiskVersion(outside);
        return copy;
      })]
    ]);
}

const keepMine = outside => () =>
  window.padAPI.saveBeside(currentFilePath, 'other version', outside);

async function resolveOutsideChange(outside, keep) {
  if (resolvingChange || changingFile) return;
  resolvingChange = changingFile = true;
  editor.readOnly = true; // Nothing typed can fall between the two versions.
  try {
    if (pendingSave) await pendingSave;
    if (outsideChange?.outside !== outside) return;
    const copy = await keep();
    if (outsideChange) {
      // The other version is safe now, so saving over exactly it is fine.
      diskContent = outside;
      clearOutsideChange();
      hasUnsavedChanges = true;
      updateStatus();
      if (musicView) renderMusic();
      await saveFile();
    }
    if (copy && !outsideChange) {
      showOutsideMessage(`Both versions are safe. The second one is “${fileName(copy)}”.`,
        [['OK', clearOutsideChange]]);
    }
  } catch (error) {
    await window.padAPI.showError(`Could not keep both versions: ${error.message ?? error}. Your writing is still in the editor.`);
  } finally {
    editor.readOnly = false;
    resolvingChange = changingFile = false;
  }
}

function renderNotes() {
  const query = search.value.trim().toLocaleLowerCase();
  noteList.replaceChildren();
  visibleNotes = [];
  if (libraryError) {
    libraryMessage.textContent = libraryError;
    return;
  }
  const today = new Date();
  const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const yesterday = new Date(midnight);
  yesterday.setDate(yesterday.getDate() - 1);
  const week = new Date(midnight);
  week.setDate(week.getDate() - week.getDay());
  let lastGroup;

  for (const note of libraryNotes) {
    if (activeFolder && !note.path.startsWith(`${activeFolder}/`)) continue;
    if (!`${note.path} ${note.excerpt}`.toLocaleLowerCase().includes(query)) continue;
    const date = note.modified == null ? null : new Date(note.modified * 1000);
    const group = !date ? 'Notes' : date >= midnight ? 'Today'
      : date >= yesterday ? 'Yesterday' : date >= week ? 'This week' : 'Earlier';
    if (group !== lastGroup) {
      const heading = document.createElement('li');
      heading.className = 'note-group';
      heading.textContent = group;
      noteList.append(heading);
      lastGroup = group;
    }

    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'note-row';
    const title = document.createElement('strong');
    title.textContent = fileName(note.path).replace(/\.(md|markdown|txt)$/i, '');
    if (date) {
      const timestamp = document.createElement('time');
      timestamp.dateTime = date.toISOString();
      timestamp.textContent = date >= midnight
        ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
        : date.toLocaleDateString([], { month: 'short', day: 'numeric' });
      button.append(timestamp);
    }
    button.append(title);
    if (note.excerpt) {
      const excerpt = document.createElement('span');
      excerpt.textContent = note.excerpt;
      button.append(excerpt);
    }
    if (note.path.includes('/')) {
      const folder = document.createElement('small');
      folder.textContent = note.path.slice(0, note.path.lastIndexOf('/'));
      button.append(folder);
    }
    button.addEventListener('click', event => {
      if (libraryView === 'notes') return openFile(() => window.padAPI.openNote(note.path));
      event.stopPropagation();
      const box = button.getBoundingClientRect();
      showNoteMenu(event.detail ? event.clientX : box.left + 24, event.detail ? event.clientY : box.bottom, note);
    });
    button.addEventListener('contextmenu', event => {
      event.preventDefault();
      showNoteMenu(event.clientX, event.clientY, note);
    });
    item.append(button);
    noteList.append(item);
    visibleNotes.push(button);
  }

  libraryMessage.textContent = visibleNotes.length ? ''
    : query ? 'No matching notes.'
      : libraryView === 'archive' ? 'Nothing archived yet.' : 'No notes here yet.';
}

async function refreshLibrary() {
  const load = ++libraryLoad;
  noteList.replaceChildren();
  folderFilters.replaceChildren();
  visibleNotes = [];
  libraryError = '';
  libraryMessage.textContent = 'Loading notes…';
  try {
    const { folder, notes, folders: onDisk = [] } = await window.padAPI.listNotes(libraryView === 'archive');
    if (load !== libraryLoad) return;
    folderBtn.title = `Notes folder: ${folder}`;
    libraryNotes = notes;
    const folders = new Map([['', notes.length]]);
    for (const { path } of notes) {
      if (!path.includes('/')) continue;
      const group = path.split('/')[0];
      folders.set(group, (folders.get(group) ?? 0) + 1);
    }
    for (const name of onDisk) if (!folders.has(name)) folders.set(name, 0);
    libraryFolders = [...folders.keys()].filter(Boolean);
    if (!folders.has(activeFolder)) activeFolder = '';
    const chips = [];
    for (const [name, count] of folders) {
      const chip = document.createElement('button');
      chip.textContent = `${name || 'All'}  ${count}`;
      chip.setAttribute('aria-pressed', String(name === activeFolder));
      chip.addEventListener('contextmenu', event => {
        if (!name) return;
        event.preventDefault();
        showFolderMenu(event.clientX, event.clientY, name);
      });
      chip.addEventListener('click', () => {
        activeFolder = name;
        for (const [folderName, control] of chips) {
          control.setAttribute('aria-pressed', String(folderName === activeFolder));
        }
        renderNotes();
      });
      chips.push([name, chip]);
      folderFilters.append(chip);
    }
    if (libraryView === 'notes') {
      const add = document.createElement('button');
      add.className = 'add-folder';
      add.textContent = '+ New folder';
      add.addEventListener('click', createFolder);
      folderFilters.append(add);
    }
    renderNotes();
  } catch (error) {
    if (load !== libraryLoad) return;
    libraryNotes = [];
    libraryError = `Could not load notes. Choose a folder from Notes. ${error.message ?? error}`;
    libraryMessage.textContent = libraryError;
  }
}

search.addEventListener('input', renderNotes);
library.addEventListener('keydown', event => {
  if (!['ArrowUp', 'ArrowDown', 'Enter'].includes(event.key)) return;
  const index = visibleNotes.indexOf(event.target);
  if (event.target !== search && index < 0) return;
  if (!visibleNotes.length) return;
  if (event.key === 'Enter') {
    if (event.target === search) {
      event.preventDefault();
      visibleNotes[0].click();
    }
    return;
  }
  event.preventDefault();
  const next = index < 0 && event.key === 'ArrowUp' ? visibleNotes.length - 1
    : Math.max(0, Math.min(visibleNotes.length - 1, index + (event.key === 'ArrowUp' ? -1 : 1)));
  visibleNotes[next].focus();
});

// Scrollbars only appear while an area is being scrolled.
for (const area of [folderFilters, songSections, document.getElementById('library-results'), editor, preview]) {
  let hideScrollbar;
  area.addEventListener('scroll', () => {
    area.classList.add('scrolling');
    clearTimeout(hideScrollbar);
    hideScrollbar = setTimeout(() => area.classList.remove('scrolling'), 900);
  });
}

function showLibrary(show) {
  if (!show) {
    libraryView = 'notes';
    folderBtn.textContent = 'Notes';
  }
  library.hidden = !show;
  libraryActions.hidden = libraryView === 'archive';
  saveBtn.disabled = show;
  folderBtn.hidden = !show;
  if (show) externalNote.hidden = true;
  allNotesBtn.hidden = viewSwitch.hidden = statusBar.hidden = show;
  if (show) {
    musicEnabled = false;
    musicView = '';
    sectionIndex = cueIndex = 0;
    lyricCommands.hidden = true;
  }
  syncMusicControls();
  editor.hidden = show || isPreview || Boolean(musicView);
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
      if (musicView) editModeBtn.click();
      currentFileId = result.fileId ?? null;
      musicEnabled = musicPreference(result.filePath, currentFileId);
      if (musicEnabled && isPreview) editModeBtn.click();
      sectionIndex = cueIndex = 0;
      lyricCommands.hidden = true;
      editor.value = result.content;
      diskContent = result.content;
      clearOutsideChange();
      editorScroll = preview.scrollTop = 0;
      currentFilePath = result.filePath;
      externalNote.hidden = !result.outsideLibrary;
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
    menuBtn.setAttribute('aria-expanded', 'false');
  }
}

const noteName = document.getElementById('note-name');
noteName.addEventListener('input', () => noteName.setCustomValidity(''));
document.getElementById('cancel-save-btn').addEventListener('click', () => saveSheet.close());
const validName = name => name && !name.startsWith('.') && !/[/:\\]/.test(name);
saveNewFolderInput.addEventListener('input', () => saveNewFolderInput.setCustomValidity(''));
document.getElementById('save-form').addEventListener('submit', event => {
  const fields = [noteName];
  if (saveFolder.value === NEW_FOLDER) fields.push(saveNewFolderInput);
  const bad = fields.find(field => !validName(field.value.trim()));
  if (bad) {
    event.preventDefault();
    bad.setCustomValidity('Enter a name without slashes, colons, or a leading period.');
    bad.reportValidity();
  }
});

// The save sheet doubles as the new note wizard. `wizard` asks for a name and
// folder up front (new folders allowed), otherwise it asks where to save.
function firstSaveDestination(content, wizard = false) {
  const name = noteName;
  name.setCustomValidity('');
  const folder = saveFolder;
  const heading = content.trim().split('\n')[0].replace(/^#+\s+/, '');
  name.value = heading.replace(/[/:\\]/g, ' ').trim().replace(/^\.+/, '').slice(0, 100)
    || 'Untitled';
  document.getElementById('save-title').textContent = wizard ? 'New note' : 'Save this note';
  document.getElementById('save-submit').textContent = wizard ? 'Create note' : 'Save';
  folder.setOptions([
    { value: '', label: 'Notes (no folder)' },
    ...libraryFolders.map(location => ({ value: location, label: location })),
    wizard ? { value: NEW_FOLDER, label: 'New folder…' }
      : { value: '/', label: 'Other location…' }
  ]);
  folder.value = activeFolder;
  saveNewFolderField.hidden = true;
  saveNewFolderInput.value = '';
  saveSheet.returnValue = '';
  return new Promise(resolve => {
    saveSheet.addEventListener('close', () => {
      if (saveSheet.returnValue !== 'save') {
        resolve(null);
        return;
      }
      const stem = name.value.trim();
      const filename = /\.md$/i.test(stem) ? stem : `${stem}.md`;
      const chosen = folder.value === NEW_FOLDER ? saveNewFolderInput.value.trim() : folder.value;
      const destination = chosen === '/' ? null
        : chosen ? `${chosen}/${filename}` : filename;
      resolve({ filename, destination, name: stem, folder: chosen });
    }, { once: true });
    saveSheet.showModal();
    name.select();
  });
}

function saveFile(copy = false) {
  if (pendingSave) return pendingSave;
  const content = editor.value;
  pendingSave = (async () => {
    try {
      const existingPath = copy ? null : currentFilePath;
      const options = !existingPath && typeof saveSheet.showModal === 'function'
        ? await firstSaveDestination(content) : {};
      if (!options) return false;
      const filePath = await window.padAPI.saveFile(
        existingPath, content, options.filename, options.destination,
        ...existingPath ? [diskContent] : []
      );
      if (!filePath) return false;
      currentFilePath = filePath;
      diskContent = content;
      if (outsideChange) clearOutsideChange();
      if (filePath !== existingPath) {
        currentFileId = null;
        if (musicEnabled) localStorage.setItem(`music-mode:${filePath}`, 'true');
        musicEnabled = musicPreference(filePath);
        if (musicEnabled && isPreview) editModeBtn.click();
        syncMusicControls();
      }
      if (options.destination) externalNote.hidden = true;
      hasUnsavedChanges = editor.value !== content;
      startAutoSave();
      updateStatus();
      return true;
    } catch (error) {
      if (error.conflict) {
        showOutsideChange(error.outside);
        return false;
      }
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
  const details = await firstSaveDestination('', true);
  if (!details) return;
  await openFile(() => window.padAPI.createNote(details.folder, details.name));
  if (currentFilePath && isPreview) editModeBtn.click();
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
    clearOutsideChange();
    diskContent = null;
    currentFilePath = null;
    currentFileId = null;
    externalNote.hidden = true;
    hasUnsavedChanges = false;
    stopAutoSave();
    showLibrary(true);
    document.getElementById('library-new-btn').focus();
    await refreshLibrary();
  } finally {
    changingFile = false;
  }
});
function closeLibraryMenus() {
  folderMenu.classList.remove('show');
  notesMenu.classList.remove('show');
  noteMenu.classList.remove('show');
  folderBtn.setAttribute('aria-expanded', 'false');
}

const folderMenu = document.getElementById('folder-menu');
const folderMenuAction = document.getElementById('folder-menu-action');
const folderSheet = document.getElementById('folder-sheet');
const folderInput = document.getElementById('folder-input');
let menuFolder = '';

function showFolderMenu(x, y, name) {
  closeLibraryMenus();
  menuFolder = name;
  document.getElementById('folder-menu-rename').hidden = libraryView === 'archive';
  folderMenuAction.textContent = libraryView === 'archive' ? 'Restore folder' : 'Archive folder';
  folderMenu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - 184))}px`;
  folderMenu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - 96))}px`;
  folderMenu.classList.add('show');
  folderMenuAction.focus();
}

folderInput.addEventListener('input', () => folderInput.setCustomValidity(''));
document.getElementById('cancel-folder-btn').addEventListener('click', () => folderSheet.close());
document.getElementById('folder-form').addEventListener('submit', event => {
  const name = folderInput.value.trim();
  if (!name || name.startsWith('.') || /[/:\\]/.test(name)) {
    event.preventDefault();
    folderInput.setCustomValidity('Enter a name without slashes, colons, or a leading period.');
    folderInput.reportValidity();
  }
});

function askFolderName({ title, submit, value, hint }) {
  document.getElementById('folder-title').textContent = title;
  document.getElementById('folder-submit').textContent = submit;
  document.getElementById('folder-hint').textContent = hint;
  folderInput.value = value;
  folderSheet.returnValue = '';
  return new Promise(resolve => {
    folderSheet.addEventListener('close', () => {
      resolve(folderSheet.returnValue === 'folder' ? folderInput.value.trim() : null);
    }, { once: true });
    folderSheet.showModal();
    folderInput.select();
  });
}

async function folderTask(task) {
  try {
    await task();
    activeFolder = '';
    await refreshLibrary();
  } catch (error) {
    await window.padAPI.showError(`Could not change the folder: ${error.message ?? error}`);
  }
}

async function createFolder() {
  const name = await askFolderName({
    title: 'New folder', submit: 'Create', value: '',
    hint: 'Folders show up as filters at the top of your notes.'
  });
  if (name) await folderTask(() => window.padAPI.createFolder(name));
}

document.getElementById('folder-menu-rename').addEventListener('click', async () => {
  const old = menuFolder;
  closeLibraryMenus();
  const name = await askFolderName({
    title: 'Rename folder', submit: 'Rename', value: old,
    hint: 'If a folder with this name already exists, the notes are combined into it.'
  });
  if (name && name !== old) await folderTask(() => window.padAPI.renameFolder(old, name));
});

folderMenuAction.addEventListener('click', () => {
  const name = menuFolder;
  closeLibraryMenus();
  return folderTask(() => window.padAPI.setFolderArchived(name, libraryView === 'notes'));
});

// The browser's own right-click menu (Reload and friends) has no place in the
// app. Text fields keep theirs for cut, copy and paste.
// Drag the window from anywhere on the title bar, even when the press starts
// on a button. A press that moves a few pixels becomes a drag and swallows
// the click that would follow it; a plain press still clicks.
let dragStart = null;
let dragged = false;
document.getElementById('title-bar').addEventListener('mousedown', event => {
  const onMenu = event.target.closest?.('.dropdown-menu');
  if (event.button !== 0 || onMenu) return;
  dragStart = { x: event.clientX, y: event.clientY };
});
document.addEventListener('mousemove', event => {
  if (!dragStart || event.buttons !== 1) return;
  if (Math.hypot(event.clientX - dragStart.x, event.clientY - dragStart.y) < 4) return;
  dragStart = null;
  dragged = true;
  window.padAPI.startDragging();
});
// A native drag swallows the mouse up, so any new press starts clean.
document.addEventListener('mousedown', () => { dragged = false; });
document.addEventListener('mouseup', () => { dragStart = null; });
document.addEventListener('click', event => {
  if (!dragged) return;
  dragged = false;
  event.stopPropagation();
  event.preventDefault();
}, true);

document.addEventListener('contextmenu', event => {
  if (!event.target.closest?.('textarea, input')) event.preventDefault();
});

let menuNote = null;
function showNoteMenu(x, y, note) {
  closeLibraryMenus();
  menuNote = note;
  noteMenuRename.hidden = noteMenuMove.hidden = libraryView === 'archive';
  noteMenuAction.textContent = libraryView === 'archive' ? 'Restore to Notes' : 'Archive';
  noteMenu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - 184))}px`;
  noteMenu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - 56))}px`;
  noteMenu.classList.add('show');
  noteMenuAction.focus();
}

const renameSheet = document.getElementById('rename-sheet');
const renameInput = document.getElementById('rename-input');
renameInput.addEventListener('input', () => renameInput.setCustomValidity(''));
document.getElementById('cancel-rename-btn').addEventListener('click', () => renameSheet.close());
document.getElementById('rename-form').addEventListener('submit', event => {
  const name = renameInput.value.trim();
  if (!name || name.startsWith('.') || /[/:\\]/.test(name)) {
    event.preventDefault();
    renameInput.setCustomValidity('Enter a name without slashes, colons, or a leading period.');
    renameInput.reportValidity();
  }
});

noteMenuRename.addEventListener('click', () => {
  const note = menuNote;
  closeLibraryMenus();
  renameInput.value = fileName(note.path).replace(/\.(md|markdown|txt)$/i, '');
  renameSheet.returnValue = '';
  renameSheet.addEventListener('close', async () => {
    if (renameSheet.returnValue !== 'rename') return;
    try {
      const moved = await window.padAPI.renameNote(note.path, renameInput.value);
      if (moved) migrateRelocatedMusicPreference(moved);
      await refreshLibrary();
    } catch (error) {
      await window.padAPI.showError(`Could not rename the note: ${error.message ?? error}`);
    }
  }, { once: true });
  renameSheet.showModal();
  renameInput.select();
});

const moveSheet = document.getElementById('move-sheet');
const moveFolder = document.getElementById('move-folder');
const newFolderField = document.getElementById('new-folder-field');
const newFolderInput = document.getElementById('new-folder-input');
makeSelect(moveFolder, value => {
  newFolderField.hidden = value !== NEW_FOLDER;
  newFolderInput.required = value === NEW_FOLDER;
  if (value === NEW_FOLDER) newFolderInput.focus();
});
newFolderInput.addEventListener('input', () => newFolderInput.setCustomValidity(''));
document.getElementById('cancel-move-btn').addEventListener('click', () => moveSheet.close());
document.getElementById('move-form').addEventListener('submit', event => {
  const name = newFolderInput.value.trim();
  if (moveFolder.value === NEW_FOLDER && (!name || name.startsWith('.') || /[/:\\]/.test(name))) {
    event.preventDefault();
    newFolderInput.setCustomValidity('Enter a name without slashes, colons, or a leading period.');
    newFolderInput.reportValidity();
  }
});

noteMenuMove.addEventListener('click', () => {
  const note = menuNote;
  closeLibraryMenus();
  const here = note.path.split('/')[0] === note.path ? '' : note.path.split('/')[0];
  moveFolder.setOptions([
    { value: '', label: 'Notes (no folder)' },
    ...libraryFolders.map(name => ({ value: name, label: name })),
    { value: NEW_FOLDER, label: 'New folder…' }
  ]);
  moveFolder.value = here;
  newFolderInput.value = '';
  newFolderField.hidden = true;
  newFolderInput.required = false;
  moveSheet.returnValue = '';
  moveSheet.addEventListener('close', async () => {
    if (moveSheet.returnValue !== 'move') return;
    const folder = moveFolder.value === NEW_FOLDER ? newFolderInput.value.trim() : moveFolder.value;
    try {
      const moved = await window.padAPI.moveNote(note.path, folder);
      if (moved) migrateRelocatedMusicPreference(moved);
      await refreshLibrary();
    } catch (error) {
      await window.padAPI.showError(`Could not move the note: ${error.message ?? error}`);
    }
  }, { once: true });
  moveSheet.showModal();
  moveSheet.focus();
});

noteMenuAction.addEventListener('click', async () => {
  const note = menuNote;
  closeLibraryMenus();
  try {
    await window.padAPI.setArchived(note.path, libraryView === 'notes');
    await refreshLibrary();
  } catch (error) {
    await window.padAPI.showError(`Could not move the note: ${error.message ?? error}`);
  }
});

folderBtn.addEventListener('click', event => {
  event.stopPropagation();
  const open = !notesMenu.classList.contains('show');
  closeLibraryMenus();
  notesMenu.classList.toggle('show', open);
  folderBtn.setAttribute('aria-expanded', String(open));
});

async function showLibraryView(view) {
  closeLibraryMenus();
  libraryView = view;
  folderBtn.textContent = view === 'archive' ? 'Archive' : 'Notes';
  libraryActions.hidden = view === 'archive';
  activeFolder = '';
  search.value = '';
  await refreshLibrary();
}
document.getElementById('view-notes-btn').addEventListener('click', () => showLibraryView('notes'));
document.getElementById('view-archive-btn').addEventListener('click', () => showLibraryView('archive'));

const icloudSheet = document.getElementById('icloud-sheet');
const icloudToggle = document.getElementById('icloud-toggle');
const icloudStatus = document.getElementById('icloud-status');

async function loadIcloud() {
  try {
    const { available, enabled } = await window.padAPI.icloudStatus();
    icloudToggle.checked = enabled;
    icloudToggle.disabled = !available && !enabled;
    icloudStatus.textContent = enabled
      ? 'On. Your notes live in iCloud Drive, in the PhantomPad folder.'
      : available ? 'Off. Your notes stay on this Mac only.'
        : 'iCloud Drive is turned off on this Mac. Turn it on in System Settings, under your Apple Account and iCloud.';
  } catch (error) {
    icloudStatus.textContent = `Could not check iCloud. ${error.message ?? error}`;
  }
}

document.getElementById('icloud-btn').addEventListener('click', () => {
  closeLibraryMenus();
  icloudSheet.showModal();
  icloudSheet.focus();
  loadIcloud();
});

icloudToggle.addEventListener('change', async () => {
  icloudToggle.disabled = true;
  icloudStatus.textContent = icloudToggle.checked
    ? 'Copying your notes to iCloud Drive…' : 'Copying your notes back to this Mac…';
  try {
    await window.padAPI.setIcloud(icloudToggle.checked);
    activeFolder = '';
    search.value = '';
    await refreshLibrary();
  } catch (error) {
    await window.padAPI.showError(`Could not change iCloud backup: ${error.message ?? error}`);
  }
  await loadIcloud();
});

document.getElementById('change-folder-btn').addEventListener('click', async () => {
  closeLibraryMenus();
  if (changingFile) return;
  changingFile = true;
  try {
    await window.padAPI.chooseNotesFolder();
    activeFolder = '';
    search.value = '';
    await refreshLibrary();
  } catch (error) {
    await window.padAPI.showError(`Could not choose the folder: ${error.message ?? error}`);
  } finally {
    changingFile = false;
  }
});
document.addEventListener('click', closeLibraryMenus);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') closeLibraryMenus();
});
saveBtn.addEventListener('click', async () => {
  if (library.hidden && !changingFile) await saveFile();
  dropdownMenu.classList.remove('show');
  menuBtn.setAttribute('aria-expanded', 'false');
});
newBtn.addEventListener('click', newFile);
document.getElementById('copy-note-btn').addEventListener('click', () => {
  if (!changingFile && !pendingSave) void saveFile(true);
});

// ---------------------------------------------------------------------------
// Menu and window controls
// ---------------------------------------------------------------------------

for (const [control, sheet] of [
  ['appearance-btn', 'appearance-sheet'],
  ['shortcuts-btn', 'shortcuts-sheet'],
  ['markdown-btn', 'markdown-sheet']
]) {
  document.getElementById(control).addEventListener('click', () => {
    dropdownMenu.classList.remove('show');
    menuBtn.setAttribute('aria-expanded', 'false');
    const dialog = document.getElementById(sheet);
    dialog.showModal();
    dialog.focus();
  });
}

// Clicking the dimmed area outside a drawer closes it.
for (const id of [
  'appearance-sheet', 'shortcuts-sheet', 'markdown-sheet',
  'unsaved-sheet', 'save-sheet', 'rename-sheet', 'icloud-sheet', 'move-sheet', 'folder-sheet'
]) {
  const dialog = document.getElementById(id);
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    const inside = event.clientX >= box.left && event.clientX <= box.right
      && event.clientY >= box.top && event.clientY <= box.bottom;
    if (!inside) dialog.close();
  });
}

menuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  closeLibraryMenus();
  menuBtn.setAttribute('aria-expanded', String(dropdownMenu.classList.toggle('show')));
});

document.addEventListener('click', (e) => {
  if (!dropdownMenu.contains(e.target) && e.target !== menuBtn) {
    dropdownMenu.classList.remove('show');
    menuBtn.setAttribute('aria-expanded', 'false');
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

editor.addEventListener('blur', () => { lyricCommands.hidden = true; });
editor.addEventListener('click', () => { lyricCommands.hidden = true; });
editor.addEventListener('keydown', (e) => {
  if (!lyricCommands.hidden && !e.isComposing && !e.metaKey && !e.ctrlKey && !e.altKey) {
    const match = lyricCommandMatch();
    if (match?.labels.length && ['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Enter') insertLyricHeading(match.labels[commandIndex]);
      else if (e.key === 'Escape') lyricCommands.hidden = true;
      else {
        const step = e.key === 'ArrowDown' ? 1 : -1;
        commandIndex = (commandIndex + step + match.labels.length) % match.labels.length;
        showLyricCommands(false);
      }
      return;
    }
    if (e.key.startsWith('Arrow')) lyricCommands.hidden = true;
  }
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
  if ((e.metaKey || e.ctrlKey) && ['=', '+', '-', '_', '0'].includes(e.key)) {
    e.preventDefault();
    if (e.key === '0') setZoom(100);
    else stepZoom(['=', '+'].includes(e.key) ? 1 : -1);
    return;
  }
  if (document.querySelector?.('dialog[open]')) return;
  if (musicView === 'cue' && !cueActions.hidden && !e.defaultPrevented
    && !e.metaKey && !e.altKey && !e.shiftKey && !e.isComposing) {
    const previous = e.ctrlKey ? e.key === 'f' : ['ArrowUp', 'ArrowLeft'].includes(e.key);
    const next = e.ctrlKey ? e.key === 'g' : ['ArrowDown', 'ArrowRight'].includes(e.key);
    if (previous || next) {
      e.preventDefault();
      stepCue(next ? 1 : -1);
      return;
    }
  }
  if (e.metaKey || e.ctrlKey) {
    if (e.key === 'f' && !library.hidden) {
      e.preventDefault();
      search.focus();
      search.select();
    }
    if (e.key === 'e' && library.hidden) {
      e.preventDefault();
      (musicEnabled ? (musicView ? editModeBtn : songModeBtn)
        : (isPreview ? editModeBtn : previewModeBtn)).click();
    }
    if (e.key === '[' && library.hidden) {
      e.preventDefault();
      allNotesBtn.click();
    }
    if (e.key === 'm') {
      e.preventDefault();
      await window.padAPI.minimizeWindow();
    }
  }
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
    if (dropdownMenu.classList.contains('show')) {
      dropdownMenu.classList.remove('show');
      menuBtn.setAttribute('aria-expanded', 'false');
    } else if (!library.hidden && search.value) {
      search.value = '';
      renderNotes();
    } else {
      window.padAPI.hideWindow();
    }
  }
});

// ---------------------------------------------------------------------------
// Quit guard handshake
// ---------------------------------------------------------------------------

async function requestQuit() {
  if (changingFile) return;
  changingFile = true;
  try {
    if (await confirmReplace(true)) await window.padAPI.quitApp();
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
