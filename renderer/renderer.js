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
let libraryFolder = '';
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
const chainSwitch = document.getElementById('chain-switch');
const stepsBtn = document.getElementById('steps-btn');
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

function updateFileStatus() {
  if (hasUnsavedChanges) {
    statusFile.textContent = currentFilePath ? 'Unsaved changes •' : 'Unsaved note •';
  } else {
    statusFile.textContent = currentFilePath ? '● Saved' : 'New note';
  }
  statusBar.classList.toggle('unsaved', hasUnsavedChanges);
}

function updateStatus() {
  updateFileStatus();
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
  isPreview = false;
  syncMusicControls();
  preview.hidden = true;
  editor.hidden = false;
  previewModeBtn.setAttribute('aria-pressed', 'false');
  editModeBtn.setAttribute('aria-pressed', 'true');
  editor.focus({ preventScroll: true });
  editor.scrollTop = editorScroll;
});

previewModeBtn.addEventListener('click', async () => {
  if (musicView) editModeBtn.click();
  lyricCommands.hidden = true;
  if (!isPreview) editorScroll = editor.scrollTop;
  isPreview = true;
  editor.hidden = true;
  preview.hidden = false;
  previewModeBtn.setAttribute('aria-pressed', 'true');
  editModeBtn.setAttribute('aria-pressed', 'false');
  syncSongHeader();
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
  musicToggle.hidden = !library.hidden || Boolean(songWorkspace);
  musicToggle.textContent = musicEnabled ? 'Disable Music Mode' : 'Enable Music Mode';
  musicToggle.setAttribute('aria-pressed', String(musicEnabled));
  songModeBtn.hidden = cueModeBtn.hidden = !musicEnabled;
  songModeBtn.setAttribute('aria-pressed', String(musicView === 'sheet'));
  cueModeBtn.setAttribute('aria-pressed', String(musicView === 'cue'));
  musicReader.hidden = !musicView || Boolean(songPanel);
  editor.classList[musicEnabled ? 'add' : 'remove']('lyric-editor');
  syncSongHeader();
}

function readLyricSections(source = editor.value, archives = false) {
  const sections = [{ name: 'Lyrics', lines: [], start: 0 }];
  let section = sections[0];
  let fence = '';
  let inArchive = false;
  let hasArchive = false;
  for (const [index, line] of source.split(/\r?\n/).entries()) {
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
        if (inArchive && heading && !/^archive(?: \d+)?$/i.test(heading[2])) {
          section.lines.push(line);
          continue;
        }
        const name = heading?.[2] ?? label;
        inArchive = /^archive(?: \d+)?$/i.test(name);
        section = { name, lines: [], start: index + 1 };
        if (inArchive) hasArchive = true;
        if (!inArchive || archives) sections.push(section);
        continue;
      }
    }
    section.lines.push(line);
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
  songLyrics.focus({ preventScroll: true });
}

musicToggle.addEventListener('click', async () => {
  if (!library.hidden) return;
  if (songTiming) await pauseSong();
  if (songPanel) chooseLyricView('');
  musicEnabled = !musicEnabled;
  if (currentFilePath) {
    const key = currentFileId ? `music-mode-id:${currentFileId}` : `music-mode:${currentFilePath}`;
    localStorage.setItem(key, String(musicEnabled));
  }
  if (isPreview || musicView) editModeBtn.click();
  lyricCommands.hidden = true;
  syncMusicControls();
  loadSong();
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
// Song chain
// ---------------------------------------------------------------------------

const MINUTE = 60 * 1000;
const SONG_LIMIT = 20 * 60 * MINUTE;
const chain = document.getElementById('song-chain');
const chainToggle = document.getElementById('chain-toggle');
const chainSteps = document.getElementById('chain-steps');
const chainMore = document.getElementById('chain-more');
const chainNext = document.getElementById('chain-next');
const timesSheet = document.getElementById('times-sheet');
const partsSheet = document.getElementById('parts-sheet');
const stepsSheet = document.getElementById('steps-sheet');
const songToolbar = document.getElementById('song-toolbar');
const songTitle = document.getElementById('song-title');
const songSet = document.getElementById('song-set');
const songViewButton = document.getElementById('song-view');
const songViewMenu = document.getElementById('song-view-menu');
const songClock = document.getElementById('song-clock');
const songProgress = document.getElementById('song-progress');
const songPage = document.getElementById('song-page');
let songPanel = '';
let checkpointPreview = null;
let chainExpanded = false;
let songWorkspace = null;
let activeSongSet = null;
let workspaceSaving = null;
let beforeSongSets = '';
let beforeHistory = '';
let workspaceError = '';
let checkpointComparison = '';
let mixOpenOnly = false;

function syncSongHeader() {
  const visible = library.hidden && musicEnabled;
  songToolbar.hidden = !visible;
  songTitle.hidden = !visible;
  songSet.hidden = !visible || !songWorkspace;
  document.getElementById('title-bar').classList.toggle('song-title-bar', visible);
  viewSwitch.hidden = !library.hidden || visible;
  if (!visible) return;
  songTitle.textContent = songWorkspace
    ? [songWorkspace.id, songWorkspace.title].filter(Boolean).join(' · ')
    : fileName(currentFilePath).replace(/\.md$/i, '');
  songTitle.title = songTitle.textContent;
  songSet.textContent = activeSongSet?.label ?? 'Ableton sets';
  songViewButton.textContent = songPanel || (musicView === 'cue' ? 'Cue'
    : musicView === 'sheet' ? 'Song sheet' : isPreview ? 'Preview' : 'Lyrics');
  allNotesBtn.setAttribute('aria-label', checkpointPreview ? 'Back to History'
    : songPanel ? 'Back to live song' : 'Back to Notes');
}

function dismissSongMenu(focus = false) {
  songViewMenu.hidden = true;
  songViewButton.setAttribute('aria-expanded', 'false');
  if (focus) songViewButton.focus({ preventScroll: true });
}

function songAction(label, action, className = '') {
  const button = document.createElement('button');
  Object.assign(button, { type: 'button', textContent: label, className });
  button.addEventListener('click', action);
  return button;
}

function showSongPanel(view) {
  workspaceError = '';
  if (view === 'History' && songPanel !== 'History') beforeHistory = songPanel;
  if (view === 'Mix Notes') beforeHistory = '';
  songPanel = view;
  checkpointPreview = null;
  checkpointComparison = '';
  songPage.hidden = false;
  editor.hidden = preview.hidden = musicReader.hidden = lyricCommands.hidden = true;
  renderSongPage();
  syncSongHeader();
  songPage.focus({ preventScroll: true });
}

function renderSongPage() {
  songPage.replaceChildren();
  if (songPanel === 'Ableton sets') {
    renderSongSets();
    return;
  }
  if (songPanel === 'Mix Notes') {
    renderMixPage();
    return;
  }
  if (songPanel === 'Song archive') {
    const ideas = document.createElement('pre');
    ideas.textContent = readLyricSections(editor.value, true)
      .filter(section => /^archive(?: \d+)?$/i.test(section.name))
      .map(section => section.lines.join('\n').trim()).filter(Boolean).join('\n\n');
    songPage.append(ideas.textContent ? ideas : songMessage('No ideas in Archive yet.'));
    return;
  }
  const checkpoints = songCheckpoints();
  if (checkpointPreview) {
    renderCheckpoint(checkpointPreview, checkpoints);
  } else if (checkpoints.length) {
    for (const snapshot of [...checkpoints].reverse()) {
      const row = songAction(snapshot.name, () => {
        checkpointPreview = snapshot;
        checkpointComparison = '';
        renderSongPage();
        syncSongHeader();
        songPage.focus({ preventScroll: true });
      }, 'song-checkpoint');
      const detail = document.createElement('small');
      const linked = songWorkspace?.sets?.find(set => set.id === snapshot.setId);
      detail.textContent = [snapshot.recovery ? 'Recovery checkpoint' : snapshot.entries ? 'Lyrics + Mix Notes' : 'Lyrics',
        linked?.label, snapshot.savedAt ? new Date(snapshot.savedAt).toLocaleString() : '']
        .filter(Boolean).join(' · ');
      row.append(detail);
      songPage.append(row);
    }
  } else {
    songPage.append(songMessage('Press ⌘S to save your first lyric version.'));
  }
  if (!checkpointPreview && songWorkspace) {
    songPage.append(songAction('Save checkpoint', () => nameCheckpoint(false), 'primary'));
  }
}

function songMessage(text) {
  const message = document.createElement('p');
  message.textContent = text;
  return message;
}

function leaveSongPanel() {
  if (checkpointComparison) {
    checkpointComparison = '';
    renderSongPage();
    songPage.focus({ preventScroll: true });
    return;
  }
  if (checkpointPreview) {
    checkpointPreview = null;
    renderSongPage();
    syncSongHeader();
    songPage.focus({ preventScroll: true });
    return;
  }
  if (songPanel === 'Ableton sets' && beforeSongSets) {
    showSongPanel(beforeSongSets);
    return;
  }
  if (songPanel === 'History' && beforeHistory) {
    const origin = beforeHistory;
    beforeHistory = '';
    showSongPanel(origin);
    return;
  }
  songPanel = '';
  songPage.hidden = true;
  syncMusicControls();
  editor.hidden = isPreview || Boolean(musicView);
  preview.hidden = !isPreview;
  (musicView ? songLyrics : isPreview ? preview : editor).focus({ preventScroll: true });
}

function chooseLyricView(view) {
  songPanel = '';
  checkpointPreview = null;
  songPage.hidden = true;
  if (view === 'preview') return previewModeBtn.click();
  if (view) openMusicView(view);
  else if (musicView || isPreview) editModeBtn.click();
  else {
    editor.hidden = false;
    syncSongHeader();
    editor.focus({ preventScroll: true });
  }
}

function openSongMenu(focusLast = false) {
  if (!songViewMenu.hidden) return dismissSongMenu(true);
  const actions = [
    ['Lyrics', () => chooseLyricView('')],
    ['Preview', () => chooseLyricView('preview')],
    ['Song sheet', () => chooseLyricView('sheet')],
    ['Cue', () => chooseLyricView('cue')],
    ...(songWorkspace ? [['Mix Notes', () => showSongPanel('Mix Notes')]] : []),
    ['History', () => showSongPanel('History')],
    ...(songWorkspace ? [['Save checkpoint…', () => nameCheckpoint(songPanel === 'Mix Notes')]] : []),
    ['Song archive', () => showSongPanel('Song archive')],
    ...(songWorkspace ? [['Rename song…', renameWorkspaceSong]] : []),
    [song ? 'Hide song steps' : 'Show song steps', () => chainSwitch.click()],
    ...(song ? [['Edit song steps…', () => stepsBtn.click()]] : [])
  ];
  songViewMenu.replaceChildren();
  let selected;
  for (const [label, action] of actions) {
    const item = songAction(label, event => {
      event?.stopPropagation();
      dismissSongMenu(true);
      return action();
    }, 'menu-button');
    item.setAttribute('role', 'menuitem');
    item.tabIndex = -1;
    if (label === songViewButton.textContent) {
      item.setAttribute('aria-current', 'page');
      selected = item;
    }
    songViewMenu.append(item);
  }
  songViewMenu.hidden = false;
  songViewButton.setAttribute('aria-expanded', 'true');
  (focusLast ? Array.from(songViewMenu.children).at(-1)
    : selected ?? songViewMenu.firstElementChild).focus();
}

songViewButton.addEventListener('click', () => openSongMenu());
songViewButton.addEventListener('keydown', event => {
  if ((!songPanel && musicView === 'cue')
    || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
  event.preventDefault();
  openSongMenu(event.key === 'ArrowUp');
});
songViewMenu.addEventListener('keydown', event => {
  const items = Array.from(songViewMenu.children);
  const index = items.indexOf(event.target);
  const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
  if (event.key === 'Tab') {
    dismissSongMenu(true);
  } else if (step || ['Home', 'End', 'Escape'].includes(event.key)) {
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') dismissSongMenu(true);
    else items[step ? (index + step + items.length) % items.length
      : event.key === 'Home' ? 0 : items.length - 1].focus();
  }
});
songClock.addEventListener('click', () => {
  chainExpanded = !chainExpanded;
  syncChainDisclosure();
  fitChain();
});
songClock.addEventListener('mousedown', event => event.preventDefault());
document.addEventListener('pointerdown', event => {
  if (!songViewMenu.hidden && !songViewMenu.contains(event.target)
    && !songViewButton.contains(event.target)) dismissSongMenu();
});

function renameWorkspaceSong() {
  const sheet = document.getElementById('song-rename-sheet');
  const input = document.getElementById('song-rename-input');
  const stillOpen = songDialogTarget();
  document.getElementById('song-rename-id').textContent = `Song ID · ${songWorkspace.id}`;
  input.value = songWorkspace.title;
  sheet.returnValue = '';
  sheet.addEventListener('close', async () => {
    if (sheet.returnValue !== 'rename' || changingFile || !stillOpen()) return;
    changingFile = true;
    try {
      if (pendingSave && !await pendingSave) return;
      if (hasUnsavedChanges && !await saveFile()) return;
      const previousPath = currentFilePath;
      const result = await window.padAPI.renameSongWorkspace(input.value.trim());
      songWorkspace = result.songWorkspace;
      currentFilePath = result.filePath;
      currentFileId = result.fileId;
      noteRelocated({ ...result, previousPath });
      syncSongHeader();
    } catch (error) {
      await window.padAPI.showError(`Could not rename the song: ${error.message ?? error}`);
    } finally {
      changingFile = false;
    }
  }, { once: true });
  sheet.showModal();
  input.select();
}

function songDialogTarget() {
  const path = currentFilePath;
  const id = songWorkspace?.id;
  return () => currentFilePath === path && songWorkspace?.id === id;
}

function saveWorkspace(patch) {
  if (!songWorkspace || workspaceSaving) return false;
  const path = currentFilePath;
  const next = { ...songWorkspace, ...patch };
  workspaceSaving = Promise.resolve().then(async () => {
    try {
      const saved = await window.padAPI.saveSongWorkspace(next);
      if (path !== currentFilePath) return false;
      songWorkspace = saved;
      activeSongSet = saved.sets.find(set => set.id === activeSongSet?.id) ?? null;
      return true;
    } catch (error) {
      if (path === currentFilePath) await window.padAPI.showError(
        `Could not save the song: ${error.message ?? error}`);
      return false;
    } finally {
      workspaceSaving = null;
    }
  });
  return workspaceSaving;
}

songSet.addEventListener('click', () => {
  if (songPanel === 'Ableton sets') return leaveSongPanel();
  beforeSongSets = songPanel;
  showSongPanel('Ableton sets');
});

function renderSongSets() {
  const heading = document.createElement('h2');
  heading.textContent = 'Ableton sets';
  songPage.append(heading, songMessage('Each set opens this song note.'));
  if (workspaceError) {
    const error = songMessage(workspaceError);
    error.setAttribute('role', 'status');
    songPage.append(error);
  }
  for (const set of songWorkspace.sets) {
    const row = document.createElement('div');
    row.className = 'song-set-row';
    const active = set.id === activeSongSet?.id;
    const open = songAction(`${set.label}${active ? ' · Current' : ''}`,
      () => switchSongSet(set), 'song-checkpoint');
    open.title = fileName(set.path);
    row.append(open, songAction('Relink…', () => linkSongSet(set)));
    const snapshot = songWorkspace.checkpoints?.find(item => item.id === set.checkpointId);
    if (snapshot) row.append(songAction(`View ${snapshot.name}`, () => {
      showSongPanel('History');
      checkpointPreview = snapshot;
      renderSongPage();
      syncSongHeader();
    }));
    songPage.append(row);
  }
  songPage.append(songAction('Link a set…', () => linkSongSet(), 'primary'));
}

async function switchSongSet(set) {
  if (changingFile || workspaceSaving) return;
  changingFile = true;
  try {
    if (pendingSave && !await pendingSave) return;
    if (hasUnsavedChanges && !await saveFile()) return;
    await window.padAPI.openSongSet(set.id);
    activeSongSet = set;
    if (set.role === 'mix') showSongPanel('Mix Notes');
    else chooseLyricView(set.role === 'vocals' ? 'cue' : '');
    syncSongHeader();
  } catch (error) {
    workspaceError = `${error.message ?? error} Retry or relink the set.`;
    renderSongPage();
  } finally {
    changingFile = false;
  }
}

async function linkSongSet(previous) {
  if (changingFile || workspaceSaving) return;
  const current = currentFilePath;
  try {
    const path = await window.padAPI.chooseSongSet();
    if (!path || current !== currentFilePath) return;
    const sheet = document.getElementById('song-set-sheet');
    const label = document.getElementById('song-set-label');
    const role = document.getElementById('song-set-role');
    document.getElementById('song-set-path').textContent = fileName(path);
    label.value = previous?.label ?? fileName(path).replace(/\.als$/i, '');
    role.value = previous?.role ?? 'mix';
    sheet.returnValue = '';
    sheet.addEventListener('close', async () => {
      if (sheet.returnValue !== 'link' || current !== currentFilePath || !label.value.trim()) return;
      const set = { ...previous, id: previous?.id ?? crypto.randomUUID(),
        label: label.value.trim(), role: role.value, path };
      const sets = previous ? songWorkspace.sets.map(item => item.id === previous.id ? set : item)
        : [...songWorkspace.sets, set];
      if (await saveWorkspace({ sets })) {
        workspaceError = '';
        renderSongPage();
      }
    }, { once: true });
    sheet.showModal();
    label.select();
  } catch (error) {
    workspaceError = String(error.message ?? error);
    renderSongPage();
  }
}

function makeCheckpoint(name, details = {}) {
  return {
    id: crypto.randomUUID(), name, lyrics: editor.value, savedAt: Date.now(),
    recovery: false, setId: null, entries: null, ...details
  };
}

const songHistoryKey = () => `song-history:${currentFileId ?? currentFilePath}`;

function songCheckpoints() {
  return songWorkspace ? songWorkspace.checkpoints ?? []
    : JSON.parse(localStorage.getItem(songHistoryKey())) ?? [];
}

async function saveSongCheckpoints(checkpoints) {
  if (songWorkspace) return saveWorkspace({ checkpoints });
  try {
    localStorage.setItem(songHistoryKey(), JSON.stringify(checkpoints));
    return true;
  } catch (error) {
    await window.padAPI.showError(`Could not add to song History: ${error.message ?? error}`);
    return false;
  }
}

async function checkpointSavedLyrics(content) {
  while (workspaceSaving) await workspaceSaving;
  const checkpoints = songCheckpoints();
  if (checkpoints.findLast(item => !item.recovery)?.lyrics === content) return true;
  const snapshot = makeCheckpoint('Saved lyrics', {
    lyrics: content, setId: activeSongSet?.id ?? null
  });
  const saved = await saveSongCheckpoints([...checkpoints, snapshot]);
  if (saved && songPanel === 'History' && !checkpointPreview) renderSongPage();
  return saved;
}

function nameCheckpoint(mix, draft = null) {
  if (!songWorkspace || workspaceSaving) return;
  const sheet = document.getElementById('checkpoint-sheet');
  const input = document.getElementById('checkpoint-name');
  const pick = document.getElementById('checkpoint-set');
  const title = document.getElementById('checkpoint-sheet-title');
  const stillOpen = songDialogTarget();
  title.textContent = mix ? 'Save mix checkpoint' : 'Save lyric checkpoint';
  input.value = draft?.name ?? '';
  pick.replaceChildren();
  const eligible = mix ? songWorkspace.sets.filter(set => set.role === 'mix') : songWorkspace.sets;
  const defaultSet = mix ? { id: '', label: 'Choose a mix set' } : { id: '', label: 'No linked set' };
  for (const set of [defaultSet, ...eligible]) {
    const option = document.createElement('option');
    option.value = set.id;
    option.textContent = set.label;
    pick.append(option);
  }
  if (mix && !eligible.length) {
    void window.padAPI.showError('Link a mix set before saving a mix checkpoint.');
    return;
  }
  pick.value = draft?.setId ?? (mix && activeSongSet?.role === 'mix' ? activeSongSet.id : '');
  pick.required = mix;
  sheet.returnValue = '';
  sheet.addEventListener('close', async () => {
    const name = input.value.trim();
    if (sheet.returnValue !== 'save' || !name || !stillOpen()) return;
    if (mix && !eligible.some(set => set.id === pick.value)) {
      nameCheckpoint(mix, { name });
      return;
    }
    const snapshot = makeCheckpoint(name, { setId: pick.value || null,
      entries: mix ? songWorkspace.entries : null });
    const sets = songWorkspace.sets.map(set => set.id === snapshot.setId
      ? { ...set, checkpointId: snapshot.id } : set);
    if (await saveWorkspace({ sets, checkpoints: [...songWorkspace.checkpoints, snapshot] })) {
      showSongPanel('History');
    } else if (stillOpen()) nameCheckpoint(mix, { name, setId: pick.value });
  }, { once: true });
  sheet.showModal();
  input.focus();
}

function renderCheckpoint(snapshot, checkpoints) {
  const index = checkpoints.findIndex(item => item === snapshot || (snapshot.id && item.id === snapshot.id));
  const previous = index > 0 && checkpoints.slice(0, index).findLast(item =>
    !item.recovery && item.lyrics !== snapshot.lyrics);
  const compareWith = (label, mode) => songAction(label, () => {
    checkpointComparison = mode;
    renderSongPage();
    songPage.focus({ preventScroll: true });
  });
  const heading = document.createElement('h2');
  heading.textContent = snapshot.name;
  songPage.append(heading);
  if (checkpointComparison === 'previous' && previous) {
    songPage.append(songMessage('Previous save → This save'));
    renderCheckpointDiff(previous.lyrics, snapshot.lyrics);
    return;
  }
  if (checkpointComparison === 'live') {
    songPage.append(songMessage('Saved checkpoint → Current draft'));
    if (snapshot.lyrics === editor.value) {
      songPage.append(songMessage('The current draft matches this save.'));
      if (previous) songPage.append(compareWith('Compare with previous save', 'previous'));
    }
    renderCheckpointDiff(snapshot.lyrics, editor.value, true);
    return;
  }
  const lyrics = document.createElement('pre');
  lyrics.textContent = snapshot.lyrics;
  songPage.append(songMessage('Saved checkpoint · Read only'), lyrics);
  if (previous) songPage.append(compareWith('Compare with previous save', 'previous'));
  songPage.append(compareWith('Compare with live lyrics', 'live'));
  if (snapshot.entries) {
    const mixHeading = document.createElement('h3');
    mixHeading.textContent = 'Saved Mix Notes';
    songPage.append(mixHeading);
    renderMixEntries(snapshot.entries, true);
    songPage.append(songAction('Open live Mix Notes', () => showSongPanel('Mix Notes')));
  }
}

function renderMixPage() {
  const entries = songWorkspace.entries;
  const tasks = entries.filter(entry => entry.task);
  const open = tasks.filter(entry => !entry.done).length;
  const summary = document.createElement('div');
  summary.className = 'mix-summary';
  const filter = songAction('Open only', () => {
    mixOpenOnly = !mixOpenOnly;
    renderSongPage();
    songPage.children[0].children[1].focus();
  });
  filter.setAttribute('aria-pressed', String(mixOpenOnly));
  summary.append(songMessage(`${open} open · ${tasks.length - open} done`), filter);
  songPage.append(summary);
  if (!entries.length) {
    songPage.append(songMessage('No mix notes yet. Add a note or a task for this song.'));
  } else if (mixOpenOnly && !open && tasks.length) {
    songPage.append(songMessage('No open tasks. Turn off Open only to see completed tasks.'));
  }
  renderMixEntries(entries.filter(entry => !mixOpenOnly || !entry.task || !entry.done), false);
  const actions = document.createElement('div');
  actions.className = 'mix-actions';
  actions.append(songAction('Add to Mix Notes', () => addMixEntry(), entries.length ? '' : 'primary'));
  if (entries.length) actions.append(songAction('Save checkpoint', () => nameCheckpoint(true)));
  songPage.append(actions);
}

function renderMixEntries(entries, readOnly) {
  for (const entry of entries) {
    const row = document.createElement(entry.task ? 'label' : 'article');
    row.className = 'mix-entry';
    row.setAttribute('data-entry-id', entry.id);
    if (entry.task) {
      const checkbox = document.createElement('input');
      Object.assign(checkbox, {
        type: 'checkbox', checked: entry.done, disabled: readOnly || Boolean(workspaceSaving)
      });
      checkbox.addEventListener('change', async () => {
        const path = currentFilePath;
        const controls = Array.from(songPage.children)
          .filter(item => item.className === 'mix-entry' && item.firstElementChild?.type === 'checkbox')
          .map(item => item.firstElementChild);
        for (const control of controls) control.disabled = true;
        const entries = songWorkspace.entries.map(item => item.id === entry.id
          ? { ...item, done: checkbox.checked } : item);
        await saveWorkspace({ entries });
        if (path !== currentFilePath || songPanel !== 'Mix Notes') return;
        const filterFocused = document.activeElement === songPage.firstElementChild?.children[1];
        renderSongPage();
        if (filterFocused) songPage.firstElementChild.children[1].focus();
        else {
          const updated = Array.from(songPage.children)
            .find(item => item.getAttribute('data-entry-id') === entry.id);
          (updated?.firstElementChild ?? songPage).focus({ preventScroll: true });
        }
      });
      row.append(checkbox);
    }
    const content = document.createElement('span');
    const value = document.createElement('span');
    value.textContent = entry.text;
    content.append(value);
    const setName = songWorkspace.sets.find(set => set.id === entry.setId)?.label;
    const fields = [setName, entry.section, entry.bar ? `bar ${entry.bar}` : ''].filter(Boolean);
    if (fields.length) {
      const meta = document.createElement('small');
      meta.textContent = fields.join(' · ');
      content.append(meta);
    }
    row.append(content);
    songPage.append(row);
  }
}

function addMixEntry(draft = null) {
  if (workspaceSaving) return;
  const sheet = document.getElementById('mix-entry-sheet');
  const type = document.getElementById('mix-entry-type');
  const input = document.getElementById('mix-entry-text');
  const mix = document.getElementById('mix-entry-set');
  const section = document.getElementById('mix-entry-section');
  const bar = document.getElementById('mix-entry-bar');
  const stillOpen = songDialogTarget();
  mix.replaceChildren();
  for (const set of [{ id: '', label: 'All mixes' }, ...songWorkspace.sets.filter(set => set.role === 'mix')]) {
    const option = document.createElement('option');
    option.value = set.id;
    option.textContent = set.label;
    mix.append(option);
  }
  mix.value = draft?.setId ?? '';
  section.value = draft?.section ?? '';
  bar.value = draft?.bar ?? '';
  input.value = draft?.text ?? '';
  type.value = draft?.task === false ? 'note' : 'task';
  sheet.returnValue = '';
  sheet.addEventListener('close', async () => {
    const text = input.value.trim();
    if (sheet.returnValue !== 'add' || !text || !stillOpen()) return;
    const entry = {
      id: draft?.id ?? crypto.randomUUID(), text, task: type.value === 'task', done: false,
      setId: mix.value || null, section: section.value.trim() || null, bar: Number(bar.value) || null
    };
    if (await saveWorkspace({ entries: [...songWorkspace.entries, entry] })) renderSongPage();
    else if (stillOpen()) addMixEntry(entry);
  }, { once: true });
  sheet.showModal();
  input.focus();
}

function sectionDiff(saved, live) {
  if (saved.join('\n') === live.join('\n')) return [];
  if (saved.length * live.length > 200_000) {
    return [...saved.map(line => ['−', line]), ...live.map(line => ['+', line])];
  }
  const table = Array.from({ length: saved.length + 1 },
    () => new Uint32Array(live.length + 1));
  for (let i = saved.length - 1; i >= 0; i--) {
    for (let j = live.length - 1; j >= 0; j--) {
      table[i][j] = saved[i] === live[j] ? table[i + 1][j + 1] + 1
        : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const lines = [];
  let i = 0;
  let j = 0;
  while (i < saved.length || j < live.length) {
    if (i < saved.length && j < live.length && saved[i] === live[j]) {
      lines.push([' ', saved[i++]]);
      j++;
    } else if (i < saved.length && (j >= live.length || table[i + 1][j] >= table[i][j + 1])) {
      lines.push(['−', saved[i++]]);
    } else lines.push(['+', live[j++]]);
  }
  return lines;
}

function checkpointSections(source) {
  const counts = new Map();
  const sections = new Map();
  for (const section of readLyricSections(source)) {
    const name = section.name.toLowerCase();
    const count = (counts.get(name) ?? 0) + 1;
    counts.set(name, count);
    sections.set(`${name}:${count}`, { ...section, ordinal: count });
  }
  return { counts, sections };
}

function renderCheckpointDiff(previous, source, canRestore = false) {
  const saved = checkpointSections(previous);
  const live = checkpointSections(source);
  for (const key of new Set([...saved.sections.keys(), ...live.sections.keys()])) {
    const before = saved.sections.get(key);
    const after = live.sections.get(key);
    const name = (before ?? after).name;
    const draftCount = live.counts.get(name.toLowerCase()) ?? 0;
    const savedCount = saved.counts.get(name.toLowerCase()) ?? 0;
    const label = Math.max(draftCount, savedCount) > 1 ? `${name} · ${(before ?? after).ordinal}` : name;
    const diff = sectionDiff(before?.lines ?? [], after?.lines ?? []);
    const section = document.createElement('section');
    const heading = document.createElement('h3');
    heading.textContent = diff.length ? label : `${label} · unchanged`;
    section.append(heading);
    for (const [sign, line] of diff) {
      const row = document.createElement('pre');
      row.className = sign === '+' ? 'diff-added' : sign === '−' ? 'diff-removed' : 'diff-context';
      row.textContent = `${sign}  ${line}`;
      section.append(row);
    }
    if (diff.length && canRestore) {
      if (before && after && draftCount === savedCount) {
        section.append(songAction(`Restore ${label}…`,
          () => confirmSectionRestore(label, before, after, source)));
      } else {
        section.append(songMessage('Match the section headings before restoring this section.'));
      }
    }
    songPage.append(section);
  }
}

function confirmSectionRestore(label, before, after, source) {
  const sheet = document.getElementById('restore-section-sheet');
  const stillOpen = songDialogTarget();
  document.getElementById('restore-section-title').textContent = `Restore ${label}?`;
  sheet.returnValue = '';
  sheet.addEventListener('close', async () => {
    if (sheet.returnValue !== 'restore' || !stillOpen() || changingFile || workspaceSaving) return;
    const path = currentFilePath;
    changingFile = true;
    try {
      if (pendingSave && !await pendingSave) return;
      const disk = await window.padAPI.readNote(path);
      if (source !== editor.value || disk !== diskContent) {
        await window.padAPI.showError('The draft changed. Review the comparison again before restoring.');
        if (disk !== diskContent) {
          if (hasUnsavedChanges || disk === null) showOutsideChange(disk);
          else showDiskVersion(disk);
        }
        renderSongPage();
        return;
      }
      const name = `Before restoring ${label}`;
      const checkpoints = songCheckpoints();
      if (!checkpoints.some(item => item.recovery && item.name === name
        && item.lyrics === source)) {
        const recovery = makeCheckpoint(name, { recovery: true });
        if (!await saveSongCheckpoints([...checkpoints, recovery])) return;
      }
      const lines = source.match(/[^\n]*\n|[^\n]+$/g) ?? [];
      const from = lines.slice(0, after.start).join('').length;
      const to = from + lines.slice(after.start, after.start + after.lines.length).join('').length;
      const eol = source.includes('\r\n') ? '\r\n' : '\n';
      const replacement = before.lines.join(eol);
      const prefix = from && source[from - 1] !== '\n' && replacement ? eol : '';
      const separator = to < source.length && before.lines.length ? eol : '';
      const next = source.slice(0, from) + prefix + replacement + separator + source.slice(to);
      if (!await window.padAPI.saveFile(path, next, undefined, undefined, diskContent)) return;
      editor.value = diskContent = next;
      hasUnsavedChanges = false;
      checkpointComparison = '';
      checkpointPreview = null;
      updateStatus();
      renderSongPage();
      const status = songMessage(`${label} restored. Your previous draft is saved in History.`);
      status.setAttribute('role', 'status');
      songPage.append(status);
    } catch (error) {
      await window.padAPI.showError(`Could not restore the section: ${error.message ?? 'The draft may have changed on disk.'}`);
    } finally {
      changingFile = false;
    }
  }, { once: true });
  sheet.showModal();
}

// Times live here, never in the note. Times in a song are in milliseconds.
let songs = JSON.parse(localStorage.getItem('song-chains')) ?? [];
let recipe = JSON.parse(localStorage.getItem('song-steps')) ?? [
  { id: 'beat', name: 'Beat', minutes: 45 },
  { id: 'freestyle', name: 'Freestyle', minutes: 20 },
  { id: 'mine', name: 'Mine', minutes: 20 },
  { id: 'write', name: 'Write', minutes: 45 },
  { id: 'record', name: 'Record', minutes: 45 },
  { id: 'fit', name: 'Fit the beat', minutes: 30 },
  { id: 'mix', name: 'Rough mix', minutes: 20 }
];
let song = null;
// Only the open song can run, and a running timer is never written to disk, so
// one song runs at a time and every launch starts paused.
let songTiming = false;
let songInterval = null;
let lastAwake = 0;
let lastWall = 0;

const saveSongs = () => localStorage.setItem('song-chains', JSON.stringify(songs));
const songTotal = () => song.steps.reduce((total, step) => total + step.spent, 0);

function duration(ms) {
  const minutes = Math.floor(ms / MINUTE);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

const newSteps = () => recipe.map(step => ({ ...step, spent: 0, extra: 0 }));
const findSong = () => songs.find(({ fileId }) => fileId && fileId === currentFileId)
  ?? songs.find(({ path }) => path === currentFilePath);

// The chain stays away until it is switched on for a song.
function loadSong() {
  const record = musicEnabled && currentFilePath ? findSong() : null;
  if (record) {
    record.path = currentFilePath;
    record.fileId = currentFileId ?? record.fileId;
  }
  song = record?.on ? record : null;
  // Edited steps still reach a song until its first start or step change.
  if (song && !song.started) song.steps = newSteps();
  drawChain();
}

chainSwitch.addEventListener('click', async () => {
  dropdownMenu.classList.remove('show');
  menuBtn.setAttribute('aria-expanded', 'false');
  if (songTiming) await pauseSong();
  let record = findSong();
  if (!record) {
    record = { path: currentFilePath, fileId: currentFileId, current: 0, steps: newSteps() };
    songs.push(record);
  }
  record.on = !record.on;
  chainExpanded = false;
  loadSong();
  saveSongs();
  editor.focus();
});

function noteRelocated(moved) {
  migrateRelocatedMusicPreference(moved);
  const { previousPath, filePath, fileId } = moved;
  const record = songs.find(entry => fileId && entry.fileId === fileId)
    ?? songs.find(({ path }) => path === previousPath);
  if (!record) return;
  Object.assign(record, { path: filePath, fileId: fileId ?? record.fileId });
  saveSongs();
}

// The path finds a song again when iCloud or another app replaces its file.
// A null target forgets the path, so a new note there never inherits times.
function relocateSongs(from, to) {
  for (const record of songs) {
    if (record.path !== from && !record.path?.startsWith(`${from}/`)) continue;
    record.path = to === null ? null : to + record.path.slice(from.length);
  }
  saveSongs();
}

async function createNote(folder, name) {
  const note = await window.padAPI.createNote(folder, name);
  if (note) relocateSongs(note.filePath, null);
  return note;
}

// The awake clock stands still while the Mac sleeps. Slow or missed ticks only
// delay the display. A sleep pauses the timer, so waking up never counts.
async function countSongTime() {
  if (!songTiming) return;
  const counted = song;
  const awake = await window.padAPI.awakeTime();
  if (!songTiming || song !== counted) return;
  const wall = Date.now();
  const elapsed = awake - lastAwake;
  const slept = wall - lastWall - elapsed > MINUTE;
  lastAwake = awake;
  lastWall = wall;
  song.steps[song.current].spent += elapsed;
  saveSongs();
  if (slept) stopSong();
  updateChain();
}

function stopSong() {
  songTiming = false;
  clearInterval(songInterval);
}

async function startSong() {
  const started = song;
  const awake = await window.padAPI.awakeTime();
  if (song !== started || songTiming) return;
  lastAwake = awake;
  lastWall = Date.now();
  songTiming = true;
  song.started = true;
  songInterval = setInterval(countSongTime, 1000);
  saveSongs();
  updateChain();
}

async function pauseSong() {
  await countSongTime();
  stopSong();
  updateChain();
}

async function goToStep(index) {
  await countSongTime();
  song.current = index;
  song.started = true;
  saveSongs();
  drawChain();
}

async function finishSong() {
  await pauseSong();
  song.finished = Date.now();
  saveSongs();
  drawChain();
}

function drawChain() {
  chain.hidden = stepsBtn.hidden = !song;
  songClock.hidden = songProgress.hidden = !song;
  chainSwitch.hidden = !musicEnabled || !currentFilePath;
  chainSwitch.textContent = song ? 'Hide song steps' : 'Show song steps';
  chainSwitch.setAttribute('aria-pressed', String(Boolean(song)));
  chainSteps.replaceChildren();
  songProgress.replaceChildren();
  if (song) {
    for (const [index, step] of song.steps.entries()) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      const name = document.createElement('span');
      name.textContent = step.name;
      button.type = 'button';
      button.title = step.name;
      button.disabled = Boolean(song.finished);
      button.setAttribute('aria-label', step.name);
      if (index === song.current && !song.finished) button.setAttribute('aria-current', 'step');
      if (step.spent && (index !== song.current || song.finished)) button.classList.add('worked');
      button.append(name);
      button.addEventListener('click', () => goToStep(index));
      item.append(button);
      chainSteps.append(item);
      const segment = document.createElement('span');
      if (index < song.current || song.finished) segment.className = 'done';
      if (index === song.current && !song.finished) segment.className = 'current';
      songProgress.append(segment);
    }
    updateChain();
  }
  syncSongHeader();
  fitChain();
}

// Step names give way to plain dots when they do not fit the pad.
function fitChain() {
  chain.classList.remove('compact');
  if (chainSteps.scrollWidth > chainSteps.clientWidth) chain.classList.add('compact');
  // Clicks in this band work without taking the keyboard from Ableton.
  const clock = songClock.getBoundingClientRect();
  const expanded = chain.getBoundingClientRect();
  void window.padAPI.setQuietArea(song ? clock.top * zoom / 100 : 0,
    song ? Math.max(clock.bottom, expanded.bottom) * zoom / 100 : 0);
}

function syncChainDisclosure() {
  const forced = ['over', 'limit'].includes(chain.getAttribute('data-state'));
  const expanded = chainExpanded || forced;
  chain.classList.toggle('collapsed', !expanded);
  songClock.setAttribute('aria-expanded', String(expanded));
}

function updateChain() {
  if (!song) return;
  const step = song.steps[song.current];
  const total = songTotal();
  const left = step.minutes * MINUTE + step.extra - step.spent;
  const seconds = left > 0 ? Math.ceil(left / 1000) : Math.floor(-left / 1000);
  const state = song.finished ? 'finished' : total >= SONG_LIMIT ? 'limit'
    : left <= 0 ? 'over' : 'working';
  const last = song.current === song.steps.length - 1;
  chain.setAttribute('data-state', state);
  chain.setAttribute('data-timer', songTiming ? 'running' : total ? 'paused' : 'new');
  chainToggle.hidden = state === 'finished';
  document.getElementById('chain-toggle-label').textContent = songTiming ? 'Pause'
    : total ? 'Resume' : 'Start';
  chainToggle.title = document.getElementById('chain-toggle-label').textContent;
  document.getElementById('chain-time').textContent = state === 'limit' ? '20h'
    : state === 'finished' ? duration(total)
    : `${left > 0 ? '' : '+'}${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const notice = state === 'finished' ? 'Finished' : state === 'limit' ? '20 hours reached'
    : state === 'over' ? 'Time’s up' : !songTiming && total ? 'Paused' : '';
  document.getElementById('chain-notice').textContent = notice;
  document.getElementById('chain-name').textContent = state === 'finished' ? '' : step.name;
  document.getElementById('chain-total').textContent = state === 'finished' ? ''
    : `${duration(total)}${state === 'over' ? '' : ' of 20h'}`;
  chainMore.hidden = !['over', 'limit'].includes(state);
  const [next, shortNext] = state === 'finished' ? ['See times', 'Times']
    : state === 'limit' || last ? ['Finish song', 'Finish'] : ['Next step', 'Next'];
  chainMore.textContent = state === 'limit' ? 'Save best parts' : '10 more minutes';
  chainMore.setAttribute('data-short', state === 'limit' ? 'Best parts' : '10 more');
  chainNext.textContent = next;
  chainNext.setAttribute('data-short', shortNext);
  document.getElementById('song-clock-step').textContent = song.finished ? '' : step.name;
  document.getElementById('song-clock-time').textContent =
    document.getElementById('chain-time').textContent;
  document.getElementById('song-clock-state').textContent =
    state === 'over' ? 'Time up' : notice || (songTiming ? 'Running' : 'Ready');
  songClock.setAttribute('data-state', state);
  syncChainDisclosure();
}

chainToggle.addEventListener('click', () => (songTiming ? pauseSong() : startSong()));
chainNext.addEventListener('click', async () => {
  if (!song.finished) {
    if (chainNext.textContent !== 'Finish song') return goToStep(song.current + 1);
    await finishSong();
  }
  showTimes();
});
chainMore.addEventListener('click', async () => {
  if (songTotal() >= SONG_LIMIT) return showParts();
  await countSongTime();
  const step = song.steps[song.current];
  step.extra = step.spent - step.minutes * MINUTE + 10 * MINUTE;
  saveSongs();
  updateChain();
});
// Keep the caret in the lyrics when a chain button is pressed.
chain.addEventListener('mousedown', event => event.preventDefault());
// Anything that moves the chain also resizes the lyrics below it.
const chainObserver = new ResizeObserver(fitChain);
for (const area of [editor, preview, songLyrics, songPage]) chainObserver.observe(area);
document.addEventListener('visibilitychange', countSongTime);

function showTimes() {
  const planned = song.steps.reduce((total, step) => total + step.minutes * MINUTE, 0);
  document.getElementById('times-total').textContent =
    `${duration(songTotal())} of work. The plan was ${duration(planned)}.`;
  const longest = Math.max(...song.steps.map(step => Math.max(step.spent, step.minutes * MINUTE)));
  const list = document.getElementById('times-list');
  list.replaceChildren();
  for (const step of song.steps) {
    const row = document.createElement('li');
    const name = document.createElement('span');
    const times = document.createElement('span');
    const bar = document.createElement('div');
    const plan = document.createElement('i');
    const real = document.createElement('i');
    name.textContent = step.name;
    const spent = document.createElement('strong');
    const planned = document.createElement('span');
    spent.textContent = duration(step.spent);
    planned.textContent = ` of ${duration(step.minutes * MINUTE)}`;
    times.append(spent, planned);
    if (step.spent > step.minutes * MINUTE) row.className = 'over';
    plan.className = 'plan';
    real.className = 'real';
    plan.style.width = `${step.minutes * MINUTE / longest * 100}%`;
    real.style.width = `${step.spent / longest * 100}%`;
    bar.append(plan, real);
    row.append(name, times, bar);
    list.append(row);
  }
  showSlowestStep();
  timesSheet.showModal();
  timesSheet.focus();
}

function showSlowestStep() {
  const box = document.getElementById('slowest-step');
  const button = document.getElementById('slowest-btn');
  const finished = songs.filter(entry => entry.finished);
  box.hidden = finished.length < 3;
  if (box.hidden) return;
  // Slowest means furthest past its planned time, on average.
  const [slowest] = recipe.map(step => {
    const times = finished.flatMap(({ steps }) => steps)
      .filter(({ id, spent }) => id === step.id && spent).map(({ spent }) => spent / MINUTE);
    const average = times.reduce((sum, time) => sum + time, 0) / (times.length || 1);
    return { step, average, over: average - step.minutes };
  }).sort((a, b) => b.over - a.over);
  const { step, average } = slowest;
  const minutes = Math.ceil(average / 5) * 5;
  button.hidden = slowest.over <= 0;
  document.getElementById('slowest-text').textContent = button.hidden
    ? 'Every step fits its planned time.'
    : `${step.name} is your slowest step. It takes ${duration(average * MINUTE)} on average and is planned for ${duration(step.minutes * MINUTE)}.`;
  button.textContent = `Plan ${duration(minutes * MINUTE)} for ${step.name}`;
  button.onclick = () => {
    saveRecipe(recipe.map(entry => (entry === step ? { ...step, minutes } : entry)));
    button.hidden = true;
    document.getElementById('slowest-text').textContent =
      `Done. New songs give ${step.name} ${duration(minutes * MINUTE)}.`;
  };
}

document.getElementById('reopen-song-btn').addEventListener('click', () => {
  delete song.finished;
  saveSongs();
  timesSheet.close();
  drawChain();
});

function showParts() {
  const list = document.getElementById('parts-list');
  const parts = readLyricSections().filter(({ lines }) => lines.join('').trim());
  const boxes = parts.map(({ name, lines }) => {
    const row = document.createElement('label');
    const text = document.createElement('span');
    const title = document.createElement('strong');
    const line = document.createElement('small');
    const box = document.createElement('input');
    title.textContent = name;
    line.textContent = lines.find(entry => entry.trim());
    box.type = 'checkbox';
    box.checked = false;
    box.className = 'switch';
    row.className = 'sheet-row';
    text.append(title, line);
    row.append(text, box);
    return { row, box };
  });
  list.replaceChildren();
  list.append(...boxes.map(({ row }) => row));
  partsSheet.returnValue = '';
  partsSheet.addEventListener('close', async () => {
    if (partsSheet.returnValue !== 'parts') return;
    const chosen = parts.filter((_, index) => boxes[index].box.checked);
    if (hasUnsavedChanges && !await saveFile()) return;
    const name = `${fileName(currentFilePath).replace(/\.(md|markdown|txt)$/i, '')} best parts`;
    const content = [`# ${name}`, ...chosen.map(part =>
      `## ${part.name}\n${part.lines.join('\n').trim()}`)].join('\n\n') + '\n';
    let created = false;
    await openFile(async () => {
      const note = await createNote('Best parts', name);
      await finishSong();
      created = Boolean(note);
      return note;
    });
    if (!created) return;
    editor.value = content;
    hasUnsavedChanges = true;
    updateStatus();
    await saveFile();
  }, { once: true });
  partsSheet.showModal();
  partsSheet.focus();
}

function saveRecipe(next) {
  recipe = next;
  localStorage.setItem('song-steps', JSON.stringify(recipe));
  loadSong();
}

let draftSteps = [];
function drawDraftSteps() {
  const list = document.getElementById('steps-list');
  list.replaceChildren();
  for (const [index, step] of draftSteps.entries()) {
    const row = document.createElement('li');
    const name = document.createElement('input');
    const minutes = document.createElement('input');
    const unit = document.createElement('span');
    Object.assign(name, { value: step.name, required: true, pattern: '.*\\S.*', maxLength: 24, className: 'name-field' });
    Object.assign(minutes, {
      type: 'number', value: step.minutes, required: true, min: 1, max: 600, className: 'name-field'
    });
    name.setAttribute('aria-label', `Step ${index + 1} name`);
    minutes.setAttribute('aria-label', `Step ${index + 1} minutes`);
    unit.textContent = 'min';
    name.addEventListener('input', () => { step.name = name.value; });
    minutes.addEventListener('input', () => { step.minutes = Number(minutes.value); });
    const change = (label, text, disabled, edit) => {
      const button = document.createElement('button');
      Object.assign(button, { type: 'button', textContent: text, title: label, disabled });
      button.setAttribute('aria-label', `${label} ${step.name}`);
      button.addEventListener('click', () => {
        edit();
        drawDraftSteps();
      });
      return button;
    };
    const move = by => () => draftSteps.splice(index + by, 0, ...draftSteps.splice(index, 1));
    row.append(
      change('Move up', '↑', index === 0, move(-1)),
      change('Move down', '↓', index === draftSteps.length - 1, move(1)),
      name, minutes, unit,
      change('Remove', '×', draftSteps.length === 1, () => draftSteps.splice(index, 1))
    );
    list.append(row);
  }
}

stepsBtn.addEventListener('click', () => {
  dropdownMenu.classList.remove('show');
  menuBtn.setAttribute('aria-expanded', 'false');
  draftSteps = recipe.map(step => ({ ...step }));
  drawDraftSteps();
  stepsSheet.showModal();
  stepsSheet.focus();
});
document.getElementById('add-step-btn').addEventListener('click', () => {
  draftSteps.push({ id: `step-${Date.now()}`, name: '', minutes: 20 });
  drawDraftSteps();
  document.getElementById('steps-list').lastElementChild?.querySelector('input').focus();
});
document.getElementById('cancel-steps-btn').addEventListener('click', () => stepsSheet.close());
document.getElementById('steps-form').addEventListener('submit', () => {
  saveRecipe(draftSteps.map(step => ({ ...step, name: step.name.trim() })));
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
    if (await saveFile({ checkpoint: true })) return !hasUnsavedChanges;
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
      await saveFile({ copy: true });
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
    libraryFolder = folder;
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
  songPanel = '';
  checkpointPreview = null;
  chainExpanded = false;
  beforeHistory = beforeSongSets = '';
  songPage.hidden = true;
  document.getElementById('song-link-error').hidden = true;
  dismissSongMenu();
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
    songWorkspace = null;
    activeSongSet = null;
    mixOpenOnly = false;
    musicEnabled = false;
    musicView = '';
    sectionIndex = cueIndex = 0;
    lyricCommands.hidden = true;
  }
  syncMusicControls();
  loadSong();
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
      if (songTiming) await pauseSong();
      if (musicView) editModeBtn.click();
      currentFileId = result.fileId ?? null;
      songWorkspace = result.songWorkspace ?? null;
      activeSongSet = songWorkspace?.sets?.find(set => set.role === 'beat') ?? null;
      musicEnabled = Boolean(songWorkspace) || musicPreference(result.filePath, currentFileId);
      if (musicEnabled && isPreview) editModeBtn.click();
      sectionIndex = cueIndex = 0;
      lyricCommands.hidden = true;
      editor.value = result.content;
      diskContent = result.content;
      clearOutsideChange();
      editorScroll = preview.scrollTop = 0;
      currentFilePath = result.filePath;
      externalNote.hidden = Boolean(songWorkspace) || !result.outsideLibrary;
      hasUnsavedChanges = false;
      startAutoSave();
      showLibrary(false);
      if (result.songWorkspaceError) {
        const warning = document.getElementById('song-link-error');
        warning.textContent = `The lyrics are available. ${result.songWorkspaceError}`;
        warning.hidden = false;
      }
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

function saveFile({ copy = false, checkpoint = false } = {}) {
  const recordHistory = checkpoint && musicEnabled && !copy;
  if (pendingSave && !recordHistory) return pendingSave;
  const content = editor.value;
  const existingPath = copy ? null : currentFilePath;
  const write = async () => {
    try {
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
        songWorkspace = null;
        activeSongSet = null;
        currentFileId = null;
        if (musicEnabled) localStorage.setItem(`music-mode:${filePath}`, 'true');
        musicEnabled = musicPreference(filePath);
        if (musicEnabled && isPreview) editModeBtn.click();
        syncMusicControls();
        // Copy to Notes keeps the song and its times with the copy being edited.
        if (song) Object.assign(song, { path: filePath, fileId: null });
        loadSong();
      }
      if (options.destination) externalNote.hidden = true;
      hasUnsavedChanges = editor.value !== content;
      if (filePath !== existingPath || !autoSaveInterval) startAutoSave();
      updateFileStatus();
      if (recordHistory) return await checkpointSavedLyrics(content);
      return true;
    } catch (error) {
      if (error.conflict) {
        showOutsideChange(error.outside);
        return false;
      }
      stopAutoSave();
      await window.padAPI.showError(`Could not save the file: ${error.message ?? error}. Your changes are still in the editor. Try Save again.`);
      return false;
    }
  };
  const saving = (pendingSave ? pendingSave.then(saved => saved && write()) : write())
    .finally(() => { if (pendingSave === saving) pendingSave = null; });
  pendingSave = saving;
  return saving;
}

async function newFile() {
  if (changingFile) return;
  const details = await firstSaveDestination('', true);
  if (!details) return;
  await openFile(() => createNote(details.folder, details.name));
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
  if (songPanel) return leaveSongPanel();
  if (changingFile) return;
  changingFile = true;
  try {
    if (!await confirmReplace()) return;
    if (songTiming) await pauseSong();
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
  if (!name || name === old) return;
  await folderTask(async () => {
    await window.padAPI.renameFolder(old, name);
    relocateSongs(`${libraryFolder}/${old}`, `${libraryFolder}/${name}`);
  });
});

folderMenuAction.addEventListener('click', () => {
  const name = menuFolder;
  closeLibraryMenus();
  const archiving = libraryView === 'notes';
  return folderTask(async () => {
    await window.padAPI.setFolderArchived(name, archiving);
    if (archiving) relocateSongs(`${libraryFolder}/${name}`, null);
  });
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
document.addEventListener('mousedown', event => {
  dragged = false;
  if (!isWindowFocused && !chain.contains(event.target) && !songClock.contains(event.target)) {
    void window.padAPI.focusPad();
  }
});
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
      if (moved) noteRelocated(moved);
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
      if (moved) noteRelocated(moved);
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
  const archiving = libraryView === 'notes';
  closeLibraryMenus();
  try {
    await window.padAPI.setArchived(note.path, archiving);
    if (archiving) relocateSongs(`${libraryFolder}/${note.path}`, null);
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
    const previousFolder = libraryFolder;
    await refreshLibrary();
    if (previousFolder) relocateSongs(previousFolder, libraryFolder);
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
  dropdownMenu.classList.remove('show');
  menuBtn.setAttribute('aria-expanded', 'false');
  if (library.hidden && !changingFile) await saveFile({ checkpoint: true });
});
newBtn.addEventListener('click', newFile);
document.getElementById('copy-note-btn').addEventListener('click', () => {
  if (!changingFile && !pendingSave) void saveFile({ copy: true });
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
  'unsaved-sheet', 'save-sheet', 'rename-sheet', 'icloud-sheet', 'move-sheet', 'folder-sheet',
  'times-sheet', 'parts-sheet', 'steps-sheet'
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
  if (e.defaultPrevented) return;
  if (!songViewMenu.hidden) {
    if (e.key === 'Escape') {
      e.preventDefault();
      dismissSongMenu(true);
    }
    if (e.key !== 'Tab') return;
  }
  if (e.key === 'Escape' && songPanel) {
    e.preventDefault();
    if (menuBtn.getAttribute('aria-expanded') === 'true') {
      dropdownMenu.classList.remove('show');
      menuBtn.setAttribute('aria-expanded', 'false');
      songViewButton.focus();
    } else leaveSongPanel();
    return;
  }
  if (musicView === 'cue' && !songPanel && !cueActions.hidden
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
      chooseLyricView(!songPanel && isPreview ? '' : 'preview');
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
    if (library.hidden && !changingFile) await saveFile({ checkpoint: true });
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
    if (!await confirmReplace(true)) return;
    if (songTiming) await pauseSong();
    await window.padAPI.quitApp();
  } finally {
    changingFile = false;
  }
}

window.padAPI.onQuitRequest(requestQuit);
if (window.padAPI.onOpenDocument) {
  const openDocument = () => openFile(window.padAPI.takeOpenedFile);
  void window.padAPI.onOpenDocument(openDocument).then(openDocument);
}

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------

initTheme();
updateStatus();
void refreshLibrary();
