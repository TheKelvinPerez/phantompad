const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

function setup(overrides = {}, preferences = new Map()) {
  const elements = new Map();
  const node = (id = '') => ({
    value: id === 'opacity-slider' ? '85' : '', textContent: '', checked: true,
    hidden: id === 'preview' || id === 'editor',
    setAttribute() {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} },
    handlers: {}, addEventListener(name, fn) { this.handlers[name] = fn; },
    children: [], append(...children) { this.children.push(...children); },
    replaceChildren() { this.children = []; },
    setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; },
    focus() {}, contains() { return false; },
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
  let tick;
  let requestQuit;
  const errors = [];
  const api = {
    listNotes: async () => ({ folder: '/notes', notes: [] }),
    openFile: async () => null,
    createNote: async (folder, name) => ({ filePath: `/notes/${folder}/${name}.md`, content: '', outsideLibrary: false }),
    saveFile: async () => '/note.md',
    confirmUnsaved: async () => 'cancel', showError: async message => errors.push(message),
    setZoom: async () => {},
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
    setInterval: fn => { tick = fn; return 1; }, clearInterval() {}, console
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
    tick: () => tick(), quit: () => requestQuit()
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
  await h.run('saveFile(true)');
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
