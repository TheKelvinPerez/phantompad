const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
function setup() {
  const ipcMain = new EventEmitter(); ipcMain.handle = () => {};
  const app = new EventEmitter();
  let quits = 0;
  Object.assign(app, { requestSingleInstanceLock: () => true, whenReady: () => new Promise(() => {}), quit() { quits += 1; }, getPath: () => '/unused', setPath() {}, setName() {} });
  const timers = new Map();
  const errors = [];
  const electron = { app, ipcMain, dialog: { showMessageBox: async (_, options) => { errors.push(options); return { response: 2 }; } } };
  const context = vm.createContext({ require: name => name === 'electron' ? electron : require('node:module').createRequire(require.resolve('../main.js'))(name), process, console, __dirname: __dirname,
    setTimeout: fn => { const id = {}; timers.set(id, fn); return id; }, clearTimeout: id => timers.delete(id) });
  vm.runInContext(fs.readFileSync(require.resolve('../main.js'), 'utf8'), context);
  const editor = new EventEmitter();
  let crashed = false;
  editor.isCrashed = () => crashed;
  editor.send = () => {};
  context.editor = editor;
  vm.runInContext('mainWindow = { webContents: editor, getBounds: () => ({ width: 420, height: 720 }) }', context);
  return {
    ipcMain, errors, timers,
    run: code => vm.runInContext(code, context),
    quit: () => app.listeners('before-quit')[0]({ preventDefault() {} }),
    get quits() { return quits; },
    stopEditor() {
      crashed = true;
      editor.emit('render-process-gone');
    }
  };
}
test('repeated quit requests share one renderer handshake', async () => {
  const h = setup();
  const first = h.run('handleQuitAttempt()');
  const second = h.run('handleQuitAttempt()');
  assert.equal(h.ipcMain.listenerCount('editor-state-response'), 1);
  h.ipcMain.emit('editor-state-response', { sender: h.run('mainWindow.webContents') }, false, null, '');
  await Promise.all([first, second]);
  assert.equal(h.ipcMain.listenerCount('editor-state-response'), 0);
  assert.equal(h.timers.size, 0);
});
test('unresponsive renderer leaves no stale listener and reports the problem', async () => {
  const h = setup();
  const quitting = h.run('handleQuitAttempt()');
  for (const expire of h.timers.values()) expire();
  await quitting;
  assert.equal(h.ipcMain.listenerCount('editor-state-response'), 0);
  assert.equal(h.errors[0].type, 'error');
  assert.equal(h.run('isQuitting'), false);
});

test('quit succeeds if the editor has exited before or during the request', async () => {
  for (const stopBeforeQuit of [true, false]) {
    const h = setup();
    if (stopBeforeQuit) h.stopEditor();
    const quitting = h.quit();
    if (!stopBeforeQuit) h.stopEditor();
    for (const expire of h.timers.values()) expire();
    await quitting;
    assert.equal(h.quits, 1);
    assert.deepEqual(h.errors, []);
  }
});
