const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

function setup(overrides = {}, preferences = new Map(), clock = { awake: 0, wall: 0 }) {
  const elements = new Map();
  const node = (id = '') => ({
    value: id === 'opacity-slider' ? '85' : '', textContent: '', checked: true,
    hidden: ['preview', 'editor', 'song-view-menu', 'song-page'].includes(id),
    attributes: {}, setAttribute(name, value) { this.attributes[name] = value; },
    getAttribute(name) { return this.attributes[name] ?? null; },
    style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} },
    handlers: {}, addEventListener(name, fn) { this.handlers[name] = fn; },
    children: [], append(...children) { this.children.push(...children); },
    replaceChildren() { this.children = []; },
    setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; },
    focus() {}, click() { return this.handlers.click?.({ target: this, stopPropagation() {} }); },
    contains() { return false; },
    clientWidth: 420, scrollTop: 0, offsetHeight: 36,
    get offsetParent() { return element('app'); },
    get firstElementChild() { return this.children[0]; },
    getBoundingClientRect() {
      return { top: 0, left: 0, bottom: id === 'span' ? 140 : 400, height: 26 };
    },
    scrollIntoView() {}, remove() {}
  });
  const element = id => {
    if (!elements.has(id)) elements.set(id, node(id));
    return elements.get(id);
  };
  const commands = [];
  const windowHandlers = {};
  const documentHandlers = {};
  const ticks = new Map();
  let requestQuit;
  const errors = [];
  const api = {
    listNotes: async () => ({ folder: '/notes', notes: [] }),
    openFile: async () => null,
    createNote: async (folder, name) => ({ filePath: `/notes/${folder}/${name}.md`, content: '', outsideLibrary: false }),
    saveFile: async () => '/note.md',
    confirmUnsaved: async () => 'cancel', showError: async message => errors.push(message),
    setZoom: async () => {}, setQuietArea: async () => {},
    awakeTime: async () => clock.awake, quitApp: async () => {},
    onQuitRequest: handler => requestQuit = handler,
    ...overrides
  };
  const context = vm.createContext({
    document: { getElementById: element, createElement: tag => node(tag), body: element('body'), addEventListener(name, fn) { documentHandlers[name] = fn; }, hasFocus: () => true, execCommand: (...args) => { commands.push(args); return true; } },
    window: { padAPI: api, addEventListener(name, fn) { windowHandlers[name] = fn; }, getComputedStyle: () => ({
      padding: '15px 23px', paddingLeft: '23px', lineHeight: '26px'
    }) },
    localStorage: { getItem: key => preferences.get(key) ?? null,
      setItem: (key, value) => preferences.set(key, String(value)),
      removeItem: key => preferences.delete(key) },
    setInterval: (fn, ms) => { ticks.set(ms, fn); return ms; }, clearInterval: ms => ticks.delete(ms), console,
    ResizeObserver: class { observe() {} },
    crypto: require('node:crypto').webcrypto,
    Date: class extends Date { static now() { return clock.wall; } }
  });
  vm.runInContext(fs.readFileSync(require.resolve('../renderer/renderer.js'), 'utf8'), context);
  // Answers the save sheet (also the new note wizard) the way a user would.
  const answerSheet = ({ name, folder = '' } = {}) => {
    const sheet = element('save-sheet');
    element('note-name').select = element('note-name').setCustomValidity = () => {};
    sheet.showModal = () => queueMicrotask(() => {
      if (name) element('note-name').value = name;
      element('save-folder').value = folder;
      sheet.returnValue = 'save';
      sheet.handlers.close();
    });
  };
  return {
    refocus: () => windowHandlers.focus(),
    answerSheet, element, errors, commands, documentHandlers, run: code => vm.runInContext(code, context),
    edit(text) { element('editor').value = text; element('editor').handlers.input(); },
    tick: () => ticks.get(2000)(), chainTick: () => ticks.get(1000)?.(), quit: () => requestQuit()
  };
}

test('new and open preserve an unsaved note when the user cancels', async () => {
  let opened = false;
  const h = setup({ openFile: async () => { opened = true; return { filePath: '/other.md', content: 'other' }; } });
  h.answerSheet();
  h.edit('keep this');
  await h.run('newFile()');
  assert.equal(h.element('editor').value, 'keep this');
  await h.run('openFile()');
  assert.equal(opened, false);
  assert.equal(h.element('editor').value, 'keep this');
});

test('edits made during a save stay dirty and autosave on the next tick', async () => {
  let finish;
  const writes = [];
  const h = setup({ saveFile: (path, text) => {
    writes.push(text);
    return writes.length === 1 ? new Promise(resolve => finish = resolve) : Promise.resolve('/note.md');
  } });
  h.edit('first');
  const saving = h.run('saveFile()');
  h.edit('second');
  finish('/note.md');
  await saving;
  assert.match(h.element('status-file').textContent, /•/);
  await h.tick();
  assert.deepEqual(writes, ['first', 'second']);
  assert.doesNotMatch(h.element('status-file').textContent, /•/);
});

test('failed saves preserve dirty state and report an actionable error', async () => {
  const h = setup({ saveFile: async () => { throw new Error('Permission denied'); } });
  h.edit('keep this');
  await h.run('saveFile()');
  assert.match(h.element('status-file').textContent, /•/);
  assert.match(h.errors[0], /Permission denied/);
});

test('cancelling Save As prevents replacing the unsaved note', async () => {
  const h = setup({ confirmUnsaved: async () => 'save', saveFile: async () => null });
  h.answerSheet();
  h.edit('keep this');
  await h.run('newFile()');
  assert.equal(h.element('editor').value, 'keep this');
});


test('Tab inserts an undoable tab in the editor', () => {
  const h = setup();
  let prevented = false;
  h.element('editor').handlers.keydown({ key: 'Tab', preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.deepEqual(h.commands, [['insertText', false, '\t']]);

});


test('Shift Tab outdents selected lines and keeps the selection', () => {
  const h = setup();
  const editor = h.element('editor');
  editor.value = '\tone\n    two\nthree';
  editor.selectionStart = 1;
  editor.selectionEnd = 13;
  let prevented = false;
  editor.handlers.keydown({ key: 'Tab', shiftKey: true, preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.deepEqual(h.commands, [['insertText', false, 'one\ntwo']]);
  assert.equal(editor.selectionStart, 0);
  assert.equal(editor.selectionEnd, 8);
});

test('Shift Tab on an unindented line keeps focus without changing text', () => {
  const h = setup();
  const editor = h.element('editor');
  editor.value = 'text';
  editor.selectionStart = editor.selectionEnd = 2;
  let prevented = false;
  editor.handlers.keydown({ key: 'Tab', shiftKey: true, preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.deepEqual(h.commands, []);
});

test('Preview renders the draft and Edit keeps its source and selection', async () => {
  const h = setup({ renderMarkdown: async text => {
    assert.equal(text, '# Draft');
    return '<h1>Draft</h1>';
  } });
  h.edit('# Draft');
  const editor = h.element('editor');
  editor.setSelectionRange(2, 7);
  editor.scrollTop = 18;
  await h.element('preview-mode-btn').handlers.click();
  assert.equal(h.element('preview').innerHTML, '<h1>Draft</h1>');
  assert.equal(h.element('preview').hidden, false);
  assert.equal(editor.hidden, true);

  h.element('edit-mode-btn').handlers.click();
  assert.equal(h.element('preview').hidden, true);
  assert.equal(editor.hidden, false);
  assert.equal(editor.value, '# Draft');
  assert.deepEqual([editor.selectionStart, editor.selectionEnd, editor.scrollTop], [2, 7, 18]);
});

test('Quit waits for the unsaved note decision and saves before exiting', async () => {
  const actions = [];
  let decision = 'cancel';
  const h = setup({
    confirmUnsaved: async () => decision,
    saveFile: async (_, text) => {
      actions.push(text);
      return '/note.md';
    },
    quitApp: async () => actions.push('quit')
  });
  h.edit('# Keep this');
  await h.quit();
  assert.deepEqual(actions, []);
  decision = 'save';
  await h.quit();
  assert.deepEqual(actions, ['# Keep this', 'quit']);
});

test('startup lists existing notes and the library protects a draft on return', async () => {
  let decision = 'cancel';
  const h = setup({
    listNotes: async () => ({ folder: '/notes', notes: [{ path: 'Work/Ideas.md', excerpt: 'An idea', modified: null }] }),
    openNote: async path => ({ filePath: `/notes/${path}`, content: '# Ideas' }),
    confirmUnsaved: async () => decision
  });
  await new Promise(resolve => setImmediate(resolve));
  const editor = h.element('editor');
  const library = h.element('library');
  const note = h.element('note-list').children[1].children[0];
  assert.deepEqual(note.children.map(child => child.textContent), ['Ideas', 'An idea', 'Work']);
  assert.equal(editor.hidden, true);
  await note.handlers.click();
  assert.equal(library.hidden, true);
  assert.equal(editor.value, '# Ideas');

  h.edit('# New ideas');
  await h.element('all-notes-btn').handlers.click();
  assert.equal(library.hidden, true);
  assert.equal(editor.value, '# New ideas');

  decision = 'discard';
  await h.element('all-notes-btn').handlers.click();
  assert.equal(library.hidden, false);
  h.answerSheet();
  await h.element('library-new-btn').handlers.click();
  assert.equal(editor.hidden, false);
  assert.equal(editor.value, '');
});

test('library search matches excerpts and recovers from an empty result', async () => {
  const h = setup({
    listNotes: async () => ({
      folder: '/notes',
      notes: [
        { path: 'Work/Planning.md', excerpt: 'Shipping next week', modified: null },
        { path: 'Ideas/Reading.md', excerpt: 'Borrow the book', modified: null }
      ]
    })
  });
  await new Promise(resolve => setImmediate(resolve));
  const search = h.element('note-search');
  const rows = h.element('note-list');
  search.value = 'borrow';
  search.handlers.input();
  assert.equal(rows.children.length, 2);
  assert.equal(rows.children[1].children[0].children[0].textContent, 'Reading');
  search.value = 'no such note';
  search.handlers.input();
  assert.equal(rows.children.length, 0);
  assert.equal(h.element('library-message').textContent, 'No matching notes.');
  search.value = '';
  search.handlers.input();
  assert.equal(rows.children.length, 3);
});

test('New note asks for a name and folder, then opens the created note', async () => {
  const created = [];
  const h = setup({
    listNotes: async () => ({
      folder: '/notes',
      notes: [{ path: 'Work/Old.md', excerpt: '', modified: null }]
    }),
    createNote: async (...args) => {
      created.push(args);
      return { filePath: '/notes/Work/Project notes.md', content: '', outsideLibrary: false };
    }
  });
  await new Promise(resolve => setImmediate(resolve));
  h.answerSheet({ name: 'Project notes', folder: 'Work' });
  await h.element('library-new-btn').handlers.click();
  assert.deepEqual(created, [['Work', 'Project notes']]);
  assert.equal(h.element('library').hidden, true);
  assert.equal(h.element('editor').value, '');
});

test('Copy to Notes suggests the heading and saves into the chosen folder', async () => {
  const writes = [];
  const h = setup({
    listNotes: async () => ({
      folder: '/notes',
      notes: [{ path: 'Work/Old.md', excerpt: '', modified: null }]
    }),
    saveFile: async (...args) => {
      writes.push(args);
      return '/notes/Work/Project notes.md';
    }
  });
  await new Promise(resolve => setImmediate(resolve));
  h.answerSheet({ folder: 'Work' });
  h.edit('# Project notes\nFirst draft');
  await h.run('saveFile({ copy: true })');
  assert.equal(h.element('note-name').value, 'Project notes');
  assert.deepEqual(writes, [[null, '# Project notes\nFirst draft', 'Project notes.md',
    'Work/Project notes.md']]);
});

test('right-click archives a note and the Archive view restores it', async () => {
  const moves = [];
  const h = setup({
    listNotes: async archived => ({
      folder: '/notes',
      notes: [{ path: archived ? 'Old.md' : 'Work/Ideas.md', excerpt: '', modified: null }]
    }),
    setArchived: async (...args) => moves.push(args)
  });
  const rowMenu = () => h.element('note-list').children
    .map(item => item.children[0]).find(button => button?.handlers.contextmenu);
  await new Promise(resolve => setImmediate(resolve));
  rowMenu().handlers.contextmenu({ preventDefault() {}, clientX: 10, clientY: 10 });
  assert.equal(h.element('note-menu-action').textContent, 'Archive');
  await h.element('note-menu-action').handlers.click();

  await h.element('view-archive-btn').handlers.click();
  assert.equal(h.element('folder-btn').textContent, 'Archive');
  rowMenu().handlers.contextmenu({ preventDefault() {}, clientX: 10, clientY: 10 });
  assert.equal(h.element('note-menu-action').textContent, 'Restore to Notes');
  await h.element('note-menu-action').handlers.click();
  assert.deepEqual(moves, [['Work/Ideas.md', true], ['Old.md', false]]);
});

test('right-click rename sends the new name and refreshes the list', async () => {
  const renames = [];
  const h = setup({
    listNotes: async () => ({
      folder: '/notes',
      notes: [{ path: 'Work/Ideas.md', excerpt: '', modified: null }]
    }),
    renameNote: async (...args) => renames.push(args)
  });
  await new Promise(resolve => setImmediate(resolve));
  const sheet = h.element('rename-sheet');
  const input = h.element('rename-input');
  sheet.showModal = () => {};
  input.select = () => {};
  h.element('note-list').children.map(item => item.children[0])
    .find(button => button?.handlers.contextmenu)
    .handlers.contextmenu({ preventDefault() {}, clientX: 1, clientY: 1 });
  h.element('note-menu-rename').handlers.click();
  assert.equal(input.value, 'Ideas');
  input.value = 'Big ideas';
  sheet.returnValue = 'rename';
  await sheet.handlers.close();
  assert.deepEqual(renames, [['Work/Ideas.md', 'Big ideas']]);
});

test('iCloud backup toggle copies notes through the app and reloads the library', async () => {
  const calls = [];
  const h = setup({
    icloudStatus: async () => ({ available: true, enabled: calls.length > 0 }),
    setIcloud: async enabled => calls.push(enabled)
  });
  h.element('icloud-sheet').showModal = () => {};
  h.element('icloud-btn').handlers.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(h.element('icloud-status').textContent, /Off/);
  h.element('icloud-toggle').checked = true;
  await h.element('icloud-toggle').handlers.change();
  assert.deepEqual(calls, [true]);
  assert.match(h.element('icloud-status').textContent, /iCloud Drive/);
  assert.equal(h.element('icloud-toggle').checked, true);
});

test('Move to folder sends the chosen or new folder and refreshes the list', async () => {
  const moves = [];
  const h = setup({
    listNotes: async () => ({
      folder: '/notes',
      notes: [{ path: 'Idea.md', excerpt: '', modified: null },
        { path: 'songs/Old.md', excerpt: '', modified: null }]
    }),
    moveNote: async (...args) => moves.push(args)
  });
  await new Promise(resolve => setImmediate(resolve));
  const sheet = h.element('move-sheet');
  sheet.showModal = () => {};
  const open = () => {
    h.element('note-list').children.map(item => item.children[0])
      .find(button => button?.handlers.contextmenu)
      .handlers.contextmenu({ preventDefault() {}, clientX: 1, clientY: 1 });
    h.element('note-menu-move').handlers.click();
  };
  open();
  h.element('move-folder').value = 'songs';
  sheet.returnValue = 'move';
  await sheet.handlers.close();
  open();
  h.element('move-folder').value = '__new-folder__';
  h.element('new-folder-input').value = ' Lyrics ';
  sheet.returnValue = 'move';
  await sheet.handlers.close();
  assert.deepEqual(moves, [['Idea.md', 'songs'], ['Idea.md', 'Lyrics']]);
});

test('folders can be created, renamed and archived from the filter pills', async () => {
  const calls = [];
  const h = setup({
    listNotes: async () => ({
      folder: '/notes',
      notes: [{ path: 'Imported/a.md', excerpt: '', modified: null }],
      folders: ['Imported', 'Empty']
    }),
    createFolder: async name => calls.push(['create', name]),
    renameFolder: async (...args) => calls.push(['rename', ...args]),
    setFolderArchived: async (...args) => calls.push(['archive', ...args])
  });
  await new Promise(resolve => setImmediate(resolve));
  const sheet = h.element('folder-sheet');
  sheet.showModal = () => {};
  h.element('folder-input').select = () => {};
  const answer = async (open, name) => {
    const asking = open();
    h.element('folder-input').value = name;
    sheet.returnValue = 'folder';
    sheet.handlers.close();
    await asking;
  };
  const pills = () => h.element('folder-filters').children;
  assert.deepEqual(pills().map(pill => pill.textContent),
    ['All  1', 'Imported  1', 'Empty  0', '+ New folder']);
  await answer(() => pills().at(-1).handlers.click(), 'Songs');
  const menu = name => pills().find(pill => pill.textContent.startsWith(name))
    .handlers.contextmenu({ preventDefault() {}, clientX: 1, clientY: 1 });
  menu('Imported');
  await answer(() => h.element('folder-menu-rename').handlers.click(), 'Songs');
  menu('Empty');
  await h.element('folder-menu-action').handlers.click();
  assert.deepEqual(calls, [['create', 'Songs'], ['rename', 'Imported', 'Songs'],
    ['archive', 'Empty', true]]);
});

// A pad over a real temporary file. Saving follows the same rule as save_file,
// whose own check and write are covered by the Rust tests.
async function padOnDisk(t, content) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'phantompad-outside-'));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  const note = path.join(folder, 'Track.md');
  const read = file => fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  fs.writeFileSync(note, content);
  const h = setup({
    openFile: async () => ({ filePath: note, content: read(note) }),
    readNote: async file => read(file),
    saveBeside: async (file, label, text) => {
      const copy = file.replace('.md', ` (${label}).md`);
      fs.writeFileSync(copy, text, { flag: 'wx' });
      return copy;
    },
    saveFile: async (file, text, name, destination, expected) => {
      const target = file ?? path.join(folder, destination);
      if (file && read(file) !== expected) throw { conflict: true, outside: read(file) };
      fs.writeFileSync(target, text);
      return target;
    }
  });
  await h.run('openFile()');
  const banner = h.element('outside-change');
  banner.hidden = true;
  return {
    ...h, note, banner,
    onDisk: (name = 'Track.md') => read(path.join(folder, name)),
    notes: () => fs.readdirSync(folder).sort(),
    asks: () => h.element('outside-text').textContent,
    pick: label => h.element('outside-actions').children
      .find(button => button.textContent === label).handlers.click()
  };
}

test('coming back to the pad loads lines added outside and keeps the cursor and scroll', async t => {
  const pad = await padOnDisk(t, 'One\nTwo\n');
  const editor = pad.element('editor');
  editor.setSelectionRange(4, 7);
  editor.scrollTop = 30;
  fs.appendFileSync(pad.note, 'Practiced\n');
  await pad.refocus();
  assert.equal(editor.value, 'One\nTwo\nPracticed\n');
  assert.deepEqual([editor.selectionStart, editor.selectionEnd, editor.scrollTop], [4, 7, 30]);
  assert.equal(pad.banner.hidden, true);

  fs.writeFileSync(pad.note, 'Title\nOne\nTwo\nPracticed\n');
  await pad.refocus();
  assert.equal(editor.value.slice(editor.selectionStart, editor.selectionEnd), 'Two');

  pad.edit(`${editor.value}Mine\n`);
  await pad.tick();
  assert.equal(pad.onDisk(), 'Title\nOne\nTwo\nPracticed\nMine\n');
});

test('unsaved edits and outside changes are both kept, whatever is chosen', async t => {
  for (const { outside, choice, open, copy } of [
    { outside: 'One\nPracticed\n', choice: 'Add them to mine', open: 'One, edited\nPracticed\n' },
    { outside: 'One\nPracticed\n', choice: 'Keep as two notes', open: 'One, edited',
      copy: ['Track (other version).md', 'One\nPracticed\n'] },
    { outside: 'Rewritten\n', choice: 'Keep mine here', open: 'One, edited',
      copy: ['Track (other version).md', 'Rewritten\n'] },
    { outside: 'Rewritten\n', choice: 'Use the other version', open: 'Rewritten\n',
      copy: ['Track (my edits).md', 'One, edited'] }
  ]) {
    const pad = await padOnDisk(t, 'One\n');
    pad.edit('One, edited');
    fs.writeFileSync(pad.note, outside);
    await pad.refocus();
    await pad.tick();
    await pad.documentHandlers.keydown({ key: 's', metaKey: true, preventDefault() {} });
    assert.equal(pad.onDisk(), outside, choice);
    assert.equal(pad.element('editor').value, 'One, edited');
    assert.match(pad.element('status-file').textContent, /•/);
    assert.equal(pad.banner.hidden, false);

    await pad.pick(choice);
    assert.equal(pad.onDisk(), open, choice);
    assert.equal(pad.element('editor').value, open);
    assert.deepEqual(pad.notes(), ['Track.md', ...copy ? [copy[0]] : []].sort());
    if (copy) assert.equal(pad.onDisk(copy[0]), copy[1]);
    assert.doesNotMatch(pad.element('status-file').textContent, /•/);
    assert.deepEqual(pad.errors, []);
  }
});

test('a note moved or deleted outside keeps its writing and can be saved again', async t => {
  const pad = await padOnDisk(t, 'Only copy\n');
  fs.rmSync(pad.note);
  await pad.refocus();
  assert.match(pad.asks(), /moved or deleted/);
  await pad.tick();
  assert.equal(pad.onDisk(), null);
  // Leaving is guarded even though nothing was typed.
  await pad.element('all-notes-btn').handlers.click();
  assert.equal(pad.element('editor').value, 'Only copy\n');

  pad.answerSheet({ name: 'Rescued' });
  await pad.pick('Save as a new note');
  assert.equal(pad.onDisk('Rescued.md'), 'Only copy\n');
  assert.equal(pad.banner.hidden, true);
  pad.edit('Only copy\nMore\n');
  await pad.tick();
  assert.equal(pad.onDisk('Rescued.md'), 'Only copy\nMore\n');
});

test('Music Mode is opt-in and reads and cues the same draft without rewriting it', async () => {
  const text = [
    '## Verse 1', 'First line', 'Second line', '', '## Archive',
    'Scratch line', '# **Rewritten song**', '### More ideas',
    '## **Alternative bars**', '> Draft lyric', '## Verse 2', 'Another draft lyric',
    '[Hook]', 'Repeat me', '[archive]', 'Final scratch line', ''
  ].join('\n');
  const h = setup({ openFile: async () => ({ filePath: '/song.md', content: text }) });
  await h.run('openFile()');
  assert.equal(h.element('song-mode-btn').hidden, true);
  h.element('music-toggle').handlers.click();
  h.element('song-mode-btn').handlers.click();
  assert.equal(h.element('music-reader').hidden, false);
  assert.deepEqual(h.element('song-sections').children.map(node => node.textContent),
    ['Verse 1', 'Hook']);
  assert.equal(h.element('song-lyrics').children[0].children[1].textContent,
    'First line\nSecond line\n');
  h.element('cue-mode-btn').handlers.click();
  assert.equal(h.element('song-lyrics').children[1].textContent, 'First line');
  const press = (key, ctrlKey = false) =>
    h.documentHandlers.keydown({ key, ctrlKey, preventDefault() {} });
  await press('ArrowDown');
  await press('g', true);
  assert.equal(h.element('song-lyrics').children[1].textContent, 'Repeat me');
  await press('f', true);
  assert.equal(h.element('song-lyrics').children[2].textContent, 'Second line');
  h.element('edit-mode-btn').handlers.click();
  assert.equal(h.element('editor').value, text);
  assert.doesNotMatch(h.element('status-file').textContent, /•/);
  await h.run('openFile()');
  assert.equal(h.element('song-mode-btn').hidden, false);
});

test('Music Mode defaults on in Songs and remembers each note across launches', async () => {
  const preferences = new Map();
  let path = '/notes/SONGS/Album/Track.md';
  const launch = () => setup({
    openFile: async () => ({ filePath: path, content: '' })
  }, preferences);
  const first = launch();
  await first.run('openFile()');
  assert.equal(first.element('song-mode-btn').hidden, false);
  first.element('music-toggle').handlers.click();

  path = '/notes/meeting.md';
  await first.run('openFile()');
  assert.equal(first.element('song-mode-btn').hidden, true);
  first.element('music-toggle').handlers.click();
  await first.element('all-notes-btn').handlers.click();

  const restarted = launch();
  await restarted.run('openFile()');
  assert.equal(restarted.element('song-mode-btn').hidden, false);
  path = '/notes/SONGS/Album/Track.md';
  await restarted.run('openFile()');
  assert.equal(restarted.element('song-mode-btn').hidden, true);
  path = '/notes/Songs/New.md';
  await restarted.run('openFile()');
  assert.equal(restarted.element('song-mode-btn').hidden, false);
});

test('the Music Mode slash menu inserts a Markdown heading through the editor', async () => {
  const h = setup({ openFile: async () => ({ filePath: '/song.md', content: '' }) });
  await h.run('openFile()');
  h.element('music-toggle').handlers.click();
  const verses = '\n## Verse\nOne\n## Verse 2\nTwo';
  for (const [command, label, rest = ''] of [
    ['/ho', 'Hook'], ['/ar', 'Archive'], ['/intro', 'Intro'], ['/verse', 'Verse 1'],
    ['/verse', 'Verse 3', verses], ['/verse 2', 'Verse 2'], ['/Verse 12', 'Verse 12', verses],
    ['/hook intro', 'Hook Intro'], ['/pre-chorus 2', 'Pre-Chorus 2']
  ]) {
    h.element('editor').setSelectionRange(command.length, command.length);
    h.edit(command + rest);
    assert.equal(h.element('lyric-commands').children[0].textContent, label);
    assert.equal(h.element('lyric-commands').style.top, '144px');
    h.element('editor').scrollTop = 30;
    h.element('editor').handlers.input();
    assert.equal(h.element('lyric-commands').style.top, '114px');
    h.element('editor').scrollTop = 0;
    h.element('editor').handlers.keydown({
      key: 'Enter', preventDefault() {}, stopPropagation() {}
    });
    assert.deepEqual(h.commands.at(-1), ['insertText', false, `## ${label}\n`]);
  }
});

test('Command plus, minus and zero resize the pad and the size survives a relaunch', async () => {
  const preferences = new Map();
  const sizes = [];
  const launch = () => setup({ setZoom: async scale => sizes.push(scale) }, preferences);
  const h = launch();
  const press = key => h.documentHandlers.keydown({ key, metaKey: true, preventDefault() {} });
  for (const key of ['=', '+', '-', '0', '-', '-', '-']) await press(key);
  assert.deepEqual(sizes, [1.1, 1.25, 1.1, 1, 0.9, 0.8, 0.8]);
  for (let i = 0; i < 9; i++) await press('=');
  assert.equal(sizes.at(-1), 2);
  assert.equal(launch().element('zoom-value').textContent, '200%');
  assert.equal(sizes.at(-1), 2);
});

test('an archive-only draft does not expose the scratch section or cue controls', async () => {
  const h = setup({
    openFile: async () => ({ filePath: '/song.md', content: '## Archive\nDraft idea' })
  });
  await h.run('openFile()');
  h.element('music-toggle').handlers.click();
  h.element('cue-mode-btn').handlers.click();
  assert.equal(h.element('song-sections').children.length, 0);
  assert.equal(h.element('cue-actions').hidden, true);
  assert.equal(h.element('song-lyrics').textContent, 'Add lyrics outside Archive in Write.');
});


test('Music Mode follows the same file when its path changes', async () => {
  const preferences = new Map([['music-mode:/notes/First.md', 'true']]);
  let filePath = '/notes/First.md';
  let fileId = 'volume:inode:created';
  const h = setup({
    openFile: async () => ({ filePath, fileId, content: '' })
  }, preferences);
  await h.run('openFile()');
  assert.equal(h.element('song-mode-btn').hidden, false);
  assert.equal(preferences.has('music-mode:/notes/First.md'), false);

  filePath = '/notes/Projects/Renamed.md';
  await h.run('openFile()');
  assert.equal(h.element('song-mode-btn').hidden, false);
  h.element('music-toggle').handlers.click();

  filePath = '/notes/Songs/Renamed.md';
  await h.run('openFile()');
  assert.equal(h.element('song-mode-btn').hidden, true);
  fileId = 'volume:other-inode:created';
  await h.run('openFile()');
  assert.equal(h.element('song-mode-btn').hidden, false);
});

const MINUTE = 60 * 1000;

// The small line under the time: what happened, then the step.
const state = pad => ['chain-notice', 'chain-name'].map(pad.text).filter(Boolean).join(' · ');

// Drives the chain the way a person does: buttons, passing time, and what shows.
function songPad({ preferences = new Map(), note = {}, ...overrides } = {}) {
  const clock = { awake: 0, wall: 1e12 };
  const writes = [];
  const h = setup({
    openFile: async () => ({ filePath: '/notes/Songs/Track.md', fileId: 'track', content: 'Lyric\n', ...note }),
    saveFile: async (path, text) => { writes.push(text); return path; },
    ...overrides
  }, preferences, clock);
  const text = id => h.element(id).textContent;
  for (const id of ['times-sheet', 'parts-sheet', 'steps-sheet']) {
    h.element(id).showModal = () => { h.element(id).open = true; };
    h.element(id).close = () => {};
  }
  return {
    ...h, clock, preferences, writes, text,
    // Opens the song and switches its steps on, unless they already are.
    async open() {
      await h.run('openFile()');
      if (text('chain-switch') === 'Show song steps') await h.element('chain-switch').handlers.click();
    },
    click: id => h.element(id).handlers.click(),
    step: index => h.element('chain-steps').children[index].children[0],
    stepNames: () => h.element('chain-steps').children.map(item => item.children[0].title),
    lit: () => h.element('chain-steps').children
      .findIndex(item => item.children[0].attributes['aria-current']),
    async work(minutes) {
      clock.awake += minutes * MINUTE;
      clock.wall += minutes * MINUTE;
      await h.chainTick();
    }
  };
}

test('compact song History previews a checkpoint and returns to the live lyric draft', async () => {
  const pad = songPad({ note: { songWorkspace: {
    checkpoints: [{ name: 'First hook', lyrics: '## Hook\nSaved lyric' }]
  } } });
  await pad.open();
  assert.equal(pad.element('song-toolbar').hidden, false);
  assert.equal(pad.element('song-clock').getAttribute('aria-expanded'), 'false');
  await pad.click('song-view');
  const menu = pad.element('song-view-menu');
  assert.equal(menu.hidden, false);
  menu.children.find(item => item.textContent === 'History').click();
  const page = pad.element('song-page');
  assert.equal(pad.element('editor').hidden, true);
  assert.equal(menu.hidden, true);
  page.children.find(row => row.textContent === 'First hook').click();
  assert.equal(page.children.find(item => item.textContent === '## Hook\nSaved lyric')?.textContent,
    '## Hook\nSaved lyric');
  await pad.click('all-notes-btn');
  await pad.click('all-notes-btn');
  assert.equal(pad.element('editor').hidden, false);
  assert.equal(pad.element('editor').value, 'Lyric\n');
  await pad.click('song-clock');
  assert.equal(pad.element('song-clock').getAttribute('aria-expanded'), 'true');
});

test('song Lyrics can switch between Markdown Preview and the editable draft', async () => {
  const pad = songPad({
    note: { songWorkspace: { id: '01', title: 'Track', sets: [], checkpoints: [] } },
    renderMarkdown: async text => `<h2>${text.slice(3)}</h2>`
  });
  await pad.open();
  pad.edit('## Hook');
  await pad.click('song-view');
  await pad.element('song-view-menu').children.find(item => item.textContent === 'Preview').click();
  assert.equal(pad.element('song-view').textContent, 'Preview');
  assert.equal(pad.element('preview').hidden, false);
  assert.equal(pad.element('preview').innerHTML, '<h2>Hook</h2>');
  await pad.documentHandlers.keydown({ key: 'e', metaKey: true, preventDefault() {} });
  assert.equal(pad.element('song-view').textContent, 'Lyrics');
  assert.equal(pad.element('editor').hidden, false);
  assert.equal(pad.element('editor').value, '## Hook');
});

test('explicit song saves commit changed lyrics even during autosave', async () => {
  const workspace = { id: '01', title: 'Track', sets: [], checkpoints: [] };
  let finishAutosave;
  let disk;
  const pad = songPad({
    note: { songWorkspace: workspace },
    saveFile: async (path, text) => {
      if (!disk) await new Promise(resolve => { finishAutosave = resolve; });
      disk = text;
      return path;
    },
    saveSongWorkspace: async next => Object.assign(workspace, next)
  });
  await pad.open();
  pad.edit('## Hook\nFirst line');
  const autosave = pad.tick();
  assert.equal(workspace.checkpoints.length, 0);
  pad.edit('## Hook\nSecond line');
  const save = pad.documentHandlers.keydown({ key: 's', metaKey: true, preventDefault() {} });
  pad.edit('## Hook\nThird line');
  finishAutosave();
  await Promise.all([autosave, save]);
  assert.equal(disk, '## Hook\nSecond line');
  assert.deepEqual(Array.from(workspace.checkpoints, item => item.lyrics), ['## Hook\nSecond line']);
  await pad.tick();
  assert.equal(workspace.checkpoints.length, 1);
  await pad.click('save-btn');
  await pad.click('save-btn');
  assert.equal(workspace.checkpoints.length, 2);
  await pad.click('song-view');
  pad.element('song-view-menu').children.find(item => item.textContent === 'History').click();
  const page = pad.element('song-page');
  page.children[0].click();
  assert.ok(page.children.some(item => item.textContent === '## Hook\nThird line'));
  page.children.find(item => item.textContent === 'Compare with live lyrics').click();
  assert.ok(page.children.some(item => item.textContent === 'The current draft matches this save.'));
  page.children.find(item => item.textContent === 'Compare with previous save').click();
  assert.ok(page.children.some(item => item.textContent === 'Previous save → This save'));
  const hook = page.children.find(item => item.firstElementChild?.textContent === 'Hook');
  assert.deepEqual(hook.children.map(item => item.textContent), ['Hook', '−  Second line', '+  Third line']);
});

test('Music Mode keeps lyric History without a linked Ableton project', async () => {
  const preferences = new Map();
  const pad = songPad({ preferences });
  await pad.run('openFile()');
  pad.edit('## Hook\nSaved before linking');
  await pad.click('save-btn');

  const reopened = songPad({ preferences });
  await reopened.run('openFile()');
  assert.equal(reopened.element('song-toolbar').hidden, false);
  await reopened.click('song-view');
  reopened.element('song-view-menu').children.find(item => item.textContent === 'History').click();
  const page = reopened.element('song-page');
  page.children[0].click();
  assert.ok(page.children.some(item => item.textContent === '## Hook\nSaved before linking'));
});

test('a linked mix preserves checkpoint lyrics and completed tasks while the live Hook can be restored', async () => {
  let disk = '# Song\n\n## Hook\nOld line\n\n## Verse 1\nKeep me\n';
  let workspace = {
    id: '01', title: 'After Hours', sets: [
      { id: 'beat', role: 'beat', label: 'Beat', path: 'Beat.als' },
      { id: 'mix-a', role: 'mix', label: 'Mix A', path: 'Mix A.als' }
    ], entries: [], checkpoints: []
  };
  const setOpens = [];
  let rejectEntry = true;
  let finishToggle;
  const pad = setup({
    openFile: async () => ({ filePath: '/song/00_Project Info/Lyrics.md', content: disk,
      fileId: 'song-note', songWorkspace: workspace }),
    readNote: async () => disk,
    saveFile: async (path, next, _name, _destination, expected) => {
      assert.equal(expected, disk);
      disk = next;
      return path;
    },
    openSongSet: async id => setOpens.push(id),
    saveSongWorkspace: async next => {
      if (rejectEntry && next.entries.length) {
        rejectEntry = false;
        throw new Error('Disk full');
      }
      if (next.entries.some(entry => entry.done)
        && !workspace.entries.some(entry => entry.done)) {
        await new Promise(resolve => { finishToggle = resolve; });
      }
      return workspace = structuredClone(next);
    }
  });
  const node = pad.element;
  const page = node('song-page');
  const act = (parent, text) => {
    const child = parent.children.find(item => item.textContent === text);
    assert.ok(child, `expected action: ${text}`);
    return child.click();
  };
  const answer = async (id, value, fields = {}) => {
    const sheet = node(id);
    for (const [name, text] of Object.entries(fields)) node(name).value = text;
    sheet.returnValue = value;
    await sheet.handlers.close();
  };
  for (const id of ['mix-entry-sheet', 'checkpoint-sheet', 'restore-section-sheet']) {
    node(id).showModal = () => {};
  }
  await node('open-btn').click();
  assert.equal(node('song-title').textContent, '01 · After Hours');
  node('song-set').click();
  const mixLink = page.children.find(row => row.children[0]?.textContent === 'Mix A');
  await mixLink.children[0].click();
  assert.deepEqual(setOpens, ['mix-a']);
  assert.equal(node('song-view').textContent, 'Mix Notes');

  act(page.children.at(-1), 'Add to Mix Notes');
  await answer('mix-entry-sheet', 'add', {
    'mix-entry-type': 'task', 'mix-entry-text': 'Check the kick and bass in mono'
  });
  assert.equal(node('mix-entry-text').value, 'Check the kick and bass in mono');
  assert.match(pad.errors.at(-1), /Disk full/);
  await answer('mix-entry-sheet', 'add');
  const checkbox = page.children.find(row => row.className === 'mix-entry').children[0];
  checkbox.checked = true;
  const toggle = checkbox.handlers.change();
  act(page.firstElementChild, 'Open only');
  assert.equal(page.children.find(row => row.className === 'mix-entry').children[0].disabled, true);
  await Promise.resolve();
  finishToggle();
  await toggle;
  assert.equal(page.children.some(row => row.className === 'mix-entry'), false);
  await node('open-btn').click();
  node('song-view').click();
  act(node('song-view-menu'), 'Mix Notes');
  act(page.children.at(-1), 'Save checkpoint');
  assert.equal(node('checkpoint-set').value, '');
  assert.deepEqual(node('checkpoint-set').children.map(option => option.value), ['', 'mix-a']);
  await answer('checkpoint-sheet', 'save', {
    'checkpoint-name': 'Mix A bounce', 'checkpoint-set': 'mix-a'
  });
  assert.equal(workspace.sets[1].checkpointId, workspace.checkpoints[0].id);

  node('song-view').click();
  act(node('song-view-menu'), 'Lyrics');
  pad.edit('# Song\n\n## Hook\nNew line\n\n## Verse 1\nKeep me\n');
  await pad.tick();
  node('song-view').click();
  act(node('song-view-menu'), 'History');
  act(page, 'Mix A bounce');
  assert.equal(page.children.find(row => row.className === 'mix-entry').children[0].checked, true);
  act(page, 'Compare with live lyrics');
  const hook = page.children.find(row => row.children[0]?.textContent === 'Hook');
  assert.ok(hook.children.some(row => row.textContent === '+  New line'));
  act(hook, 'Restore Hook…');
  await answer('restore-section-sheet', 'restore');
  assert.equal(disk, '# Song\n\n## Hook\nOld line\n\n## Verse 1\nKeep me\n');
  assert.match(workspace.checkpoints.at(-1).lyrics, /New line/);
  assert.equal(workspace.checkpoints[0].entries[0].done, true);
});

test('song dialogs cannot rename or save content into a different song opened while typing', async () => {
  let id = 1;
  let writes = 0;
  const pad = setup({
    openFile: async () => ({
      filePath: `/song/${id}/00_Project Info/Lyrics.md`, content: '## Hook\n',
      songWorkspace: { id: String(id), title: '', sets: [], entries: [], checkpoints: [] }
    }),
    saveSongWorkspace: async () => { writes++; },
    renameSongWorkspace: async () => { writes++; }
  });
  const node = pad.element;
  for (const [sheet, menu, result] of [
    ['song-rename-sheet', 'Rename song…', 'rename'],
    ['checkpoint-sheet', 'Save checkpoint…', 'save'],
    ['mix-entry-sheet', 'Add to Mix Notes', 'add']
  ]) {
    node(sheet).showModal = () => {};
    node('song-rename-input').select = () => {};
    await node('open-btn').click();
    node('song-view').click();
    const songMenu = node('song-view-menu');
    if (sheet === 'mix-entry-sheet') {
      songMenu.children.find(row => row.textContent === 'Mix Notes').click();
      node('song-page').children.at(-1).children[0].click();
    } else songMenu.children.find(row => row.textContent === menu).click();
    id++;
    await node('open-btn').click();
    node('song-rename-input').value = node('checkpoint-name').value
      = node('mix-entry-text').value = 'For the previous song';
    node(sheet).returnValue = result;
    await node(sheet).handlers.close();
  }
  assert.equal(writes, 0);
  assert.equal(node('song-title').textContent, '4');
});

test('restoring lyrics to a final heading without a newline preserves that heading', async () => {
  let disk = '## Hook';
  const pad = songPad({
    note: { content: disk, songWorkspace: { sets: [], entries: [],
      checkpoints: [{ name: 'First hook', lyrics: '## Hook\nSaved line' }] } },
    readNote: async () => disk,
    saveSongWorkspace: async workspace => workspace,
    saveFile: async (path, text) => { disk = text; return path; }
  });
  await pad.open();
  const node = pad.element;
  node('restore-section-sheet').showModal = () => {};
  node('song-view').click();
  node('song-view-menu').children.find(row => row.textContent === 'History').click();
  const page = node('song-page');
  page.children.find(row => row.textContent === 'First hook').click();
  page.children.find(row => row.textContent === 'Compare with live lyrics').click();
  page.children.find(row => row.children.some(item => item.textContent === 'Restore Hook…'))
    .children.find(item => item.textContent === 'Restore Hook…').click();
  node('restore-section-sheet').returnValue = 'restore';
  await node('restore-section-sheet').handlers.close();
  assert.equal(disk, '## Hook\nSaved line');
});

test('a song shows its chain and counts only running time, and other notes show nothing', async () => {
  const pad = songPad();
  await pad.run('openFile()');
  assert.deepEqual([pad.element('song-chain').hidden, pad.text('chain-switch')], [true, 'Show song steps']);
  await pad.click('chain-switch');
  assert.deepEqual([pad.element('song-chain').hidden, pad.text('chain-switch')], [false, 'Hide song steps']);
  assert.deepEqual(pad.stepNames(),
    ['Beat', 'Freestyle', 'Mine', 'Write', 'Record', 'Fit the beat', 'Rough mix']);
  assert.deepEqual([pad.lit(), pad.text('chain-time'), pad.text('chain-toggle-label')], [0, '45:00', 'Start']);

  await pad.click('chain-toggle');
  await pad.work(10);
  assert.deepEqual([pad.text('chain-time'), pad.text('chain-toggle-label')], ['35:00', 'Pause']);
  await pad.click('chain-toggle');
  assert.deepEqual([state(pad), pad.text('chain-toggle-label')], ['Paused · Beat', 'Resume']);
  await pad.work(60);
  assert.equal(pad.text('chain-time'), '35:00');

  await pad.click('chain-toggle');
  await pad.click('chain-next');
  await pad.work(5);
  assert.deepEqual([pad.lit(), pad.text('chain-time')], [1, '15:00']);
  await pad.step(4).handlers.click();
  await pad.step(0).handlers.click();
  assert.deepEqual([pad.lit(), pad.text('chain-time'), pad.text('chain-total')], [0, '35:00', '15m of 20h']);

  await pad.click('chain-switch');
  assert.equal(pad.element('song-chain').hidden, true);
  await pad.work(30);
  await pad.click('chain-switch');
  assert.deepEqual([pad.text('chain-time'), state(pad)], ['35:00', 'Paused · Beat']);

  pad.edit('Lyric\nNew line\n');
  await pad.tick();
  assert.deepEqual(pad.writes, ['Lyric\nNew line\n']);

  const plain = songPad({ note: { filePath: '/notes/Shopping.md' } });
  await plain.run('openFile()');
  assert.equal(plain.element('song-chain').hidden, true);
  assert.equal(plain.element('chain-switch').hidden, true);
});

test('sleep is not counted and leaves the timer paused, and a late tick is counted in full', async () => {
  const pad = songPad();
  await pad.open();
  await pad.click('chain-toggle');
  await pad.work(20);
  assert.equal(pad.text('chain-time'), '25:00');
  pad.clock.awake += 2 * MINUTE;
  pad.clock.wall += 9 * 60 * MINUTE;
  await pad.chainTick();
  assert.deepEqual([pad.text('chain-time'), state(pad)], ['23:00', 'Paused · Beat']);
});

test('when time ends the chain offers more time, and at 20 hours it offers to finish', async () => {
  const pad = songPad({ note: { content: '## Hook\nKeep me\n## Verse 1\nLeave me\n' } });
  await pad.open();
  await pad.click('chain-toggle');
  await pad.work(47);
  assert.deepEqual([pad.text('chain-time'), state(pad)], ['+2:00', 'Time’s up · Beat']);
  assert.deepEqual([pad.text('chain-more'), pad.text('chain-next')], ['10 more minutes', 'Next step']);
  assert.equal(pad.element('song-clock').getAttribute('aria-expanded'), 'true');
  await pad.click('chain-more');
  assert.equal(pad.text('chain-time'), '10:00');
  assert.equal(pad.element('chain-more').hidden, true);

  await pad.work(20 * 60);
  assert.equal(state(pad), '20 hours reached · Beat');
  assert.deepEqual([pad.text('chain-more'), pad.text('chain-next')], ['Save best parts', 'Finish song']);
  await pad.click('chain-more');
  const [hook] = pad.element('parts-list').children;
  hook.children[1].checked = true;
  pad.element('parts-sheet').returnValue = 'parts';
  await pad.element('parts-sheet').handlers.close();
  assert.deepEqual(pad.writes, ['# Track best parts\n\n## Hook\nKeep me\n']);
  assert.deepEqual(pad.errors, []);
  await pad.open();
  assert.equal(state(pad), 'Finished');
});

test('the step and times survive quitting, renaming and moving, and leaving a song pauses it', async () => {
  const preferences = new Map();
  const first = songPad({ preferences });
  await first.open();
  await first.click('chain-toggle');
  await first.click('chain-next');
  await first.work(5);
  first.clock.awake += MINUTE;
  first.clock.wall += MINUTE;
  await first.quit();

  let relocated;
  const second = songPad({
    preferences,
    listNotes: async () => ({ folder: '/notes', notes: [{ path: 'Songs/Track.md', excerpt: '', modified: null }] }),
    renameNote: async () => relocated,
    openFile: async () => ({ filePath: '/notes/Songs/Better.md', fileId: 'replaced', content: '' })
  });
  await new Promise(resolve => setImmediate(resolve));
  relocated = { previousPath: '/notes/Songs/Track.md', filePath: '/notes/Songs/Better.md', fileId: 'track' };
  const row = second.element('note-list').children[1].children[0];
  row.handlers.contextmenu({ preventDefault() {}, clientX: 0, clientY: 0 });
  const sheet = second.element('rename-sheet');
  second.element('rename-input').select = () => {};
  sheet.showModal = () => { sheet.returnValue = 'rename'; };
  second.click('note-menu-rename');
  await sheet.handlers.close();
  await second.open();
  assert.deepEqual([second.lit(), second.text('chain-time'), state(second)],
    [1, '14:00', 'Paused · Freestyle']);

  await second.click('chain-toggle');
  await second.work(1);
  await second.click('all-notes-btn');
  await second.work(30);
  await second.open();
  assert.deepEqual([second.text('chain-time'), second.text('chain-toggle-label')], ['13:00', 'Resume']);
});

test('three finished songs name the slowest step and retime it for new songs only', async () => {
  const preferences = new Map();
  let id = 0;
  const pad = songPad({ preferences, openFile: async () =>
    ({ filePath: `/notes/Songs/${id}.md`, fileId: `song-${id}`, content: '' }) });
  await pad.open();
  await pad.click('chain-toggle');
  for (id = 1; id <= 3; id++) {
    await pad.open();
    await pad.step(3).handlers.click();
    await pad.click('chain-toggle');
    await pad.work(62);
    await pad.step(6).handlers.click();
    await pad.work(10);
    await pad.click('chain-next');
    assert.equal(pad.element('times-sheet').open, true);
    assert.equal(pad.element('slowest-step').hidden, id < 3);
  }
  assert.deepEqual(pad.element('times-list').children[3].children[1].children.map(part => part.textContent),
    ['1h 2m', ' of 45m']);
  assert.match(pad.text('slowest-text'), /^Write is your slowest step/);
  pad.element('slowest-btn').onclick();
  id = 4;
  await pad.open();
  await pad.step(3).handlers.click();
  assert.equal(pad.text('chain-time'), '65:00');
  id = 0;
  await pad.open();
  await pad.step(3).handlers.click();
  assert.equal(pad.text('chain-time'), '45:00');
});

test('steps can be renamed, added, removed, reordered and retimed, and started songs keep theirs', async () => {
  let id = 'started';
  const pad = songPad({ openFile: async () =>
    ({ filePath: `/notes/Songs/${id}.md`, fileId: id, content: '' }) });
  await pad.open();
  await pad.click('chain-toggle');
  const original = pad.stepNames();
  id = 'new';
  await pad.open();
  pad.click('steps-btn');
  // Each row holds: up, down, name, minutes, "min", remove.
  const row = index => pad.element('steps-list').children[index].children;
  const type = (field, value) => { field.value = value; field.handlers.input(); };
  row(6)[5].handlers.click();
  row(1)[0].handlers.click();
  type(row(0)[2], 'Hum');
  type(row(0)[3], '15');
  pad.click('add-step-btn');
  type(row(6)[2], ' Master ');
  pad.element('steps-form').handlers.submit();
  assert.deepEqual(pad.stepNames(),
    ['Hum', 'Beat', 'Mine', 'Write', 'Record', 'Fit the beat', 'Master']);
  assert.equal(pad.text('chain-time'), '15:00');
  id = 'started';
  await pad.open();
  assert.deepEqual(pad.stepNames(), original);
});
