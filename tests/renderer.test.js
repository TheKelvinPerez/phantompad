const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup(overrides = {}) {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      value: id === 'opacity-slider' ? '85' : '', textContent: '', checked: true,
      hidden: id === 'preview', setAttribute() {}, style: {}, classList: { add() {}, remove() {}, toggle() {} },
      handlers: {}, addEventListener(name, fn) { this.handlers[name] = fn; },
      setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; },
      focus() {}, contains() { return false; }
    });
    return elements.get(id);
  };
  const commands = [];
  let tick;
  let requestQuit;
  const errors = [];
  const api = {
    openFile: async () => null, saveFile: async () => '/note.md',
    confirmUnsaved: async () => 'cancel', showError: async message => errors.push(message),
    onQuitRequest: handler => requestQuit = handler,
    ...overrides
  };
  const context = vm.createContext({
    document: { getElementById: element, body: element('body'), addEventListener() {}, hasFocus: () => true, execCommand: (...args) => { commands.push(args); return true; } },
    window: { padAPI: api, addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} },
    setInterval: fn => { tick = fn; return 1; }, clearInterval() {}, console
  });
  vm.runInContext(fs.readFileSync(require.resolve('../renderer/renderer.js'), 'utf8'), context);
  return {
    element, errors, commands, run: code => vm.runInContext(code, context),
    edit(text) { element('editor').value = text; element('editor').handlers.input(); },
    tick: () => tick(), quit: () => requestQuit()
  };
}

test('new and open preserve an unsaved note when the user cancels', async () => {
  let opened = false;
  const h = setup({ openFile: async () => { opened = true; return { filePath: '/other.md', content: 'other' }; } });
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
