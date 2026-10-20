/** 执行生产提示 effect/回调和真实队列，模拟检测晚到与路由失焦。 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const parse = file => ts.createSourceFile(file, readFileSync(new URL(file, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const overlay = parse('./home-entry-overlay.tsx');
const screen = parse('../screens/craft/select-craft-screen.tsx');
function find(root, predicate) {
  let found;
  function visit(node) {
    if (predicate(node)) found = node;
    ts.forEachChild(node, visit);
  }
  visit(root);
  assert.ok(found, '生产回调应存在');
  return found;
}
const autoEffect = find(overlay, n => ts.isCallExpression(n) && n.expression.getText(overlay) === 'useEffect' && n.arguments[1]?.getText(overlay).includes('deviceSupportStatus'));
const focusEffect = find(overlay, n => ts.isCallExpression(n) && n.expression.getText(overlay) === 'useFocusEffect');
const dismiss = find(overlay, n => ts.isFunctionDeclaration(n) && n.name?.text === 'dismissHomeDeviceSheets');
const add = find(screen, n => ts.isVariableDeclaration(n) && n.name.getText(screen) === 'handleAddCurrentModelDesign');
const ids = { UNSUPPORTED: 'device-unsupported', NOT_DETECTED: 'device-not-detected' };
function setup() {
  const module = { exports: {} };
  const code = ts.transpileModule(readFileSync(new URL('../../features/sheet-queue/index.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: () => ({}) });
  const queue = module.exports;
  const context = { ...queue, HOME_SHEET_ID: ids, useCallback: fn => fn, isFocused: true, showStartPanel: true,
    recognitionAnimationDismissed: true, recognitionAnimationWasShownRef: { current: true },
    recognitionFailureShownRef: { current: false }, deviceSupportStatus: 'checking' };
  const run = text => vm.runInNewContext(ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  run(dismiss.getText(overlay));
  return { queue, context, run, auto: () => run('(' + autoEffect.arguments[0].getText(overlay) + ')()'),
    blur: () => run('(' + focusEffect.arguments[0].getText(overlay) + ')()()') };
}

for (const [status, id] of [['unsupported', ids.UNSUPPORTED], ['not-detected', ids.NOT_DETECTED]]) {
  test(status + ': 检测在登录页完成时不弹窗，返回首页后只提示一次', () => {
    const h = setup();
    h.auto();
    h.context.isFocused = false;
    h.blur();
    h.context.deviceSupportStatus = status;
    h.auto();
    assert.equal(h.queue.getCurrentSheet(), null);
    assert.equal(h.context.recognitionFailureShownRef.current, false);
    h.context.isFocused = true;
    h.auto();
    assert.equal(h.queue.getCurrentSheet(), id);
    h.queue.dismissSheet(id);
    h.auto();
    assert.equal(h.queue.getCurrentSheet(), null);
  });
}

test('离开首页关闭当前机型提示，保留其他弹窗，返回后可恢复未处理提示', () => {
  const h = setup();
  h.context.deviceSupportStatus = 'unsupported';
  h.auto();
  h.queue.requestSheet('privacy-consent');
  h.context.isFocused = false;
  h.blur();
  assert.equal(h.queue.getCurrentSheet(), 'privacy-consent');
  h.context.isFocused = true;
  h.auto();
  assert.equal(h.queue.getCurrentSheet(), 'privacy-consent');
  h.queue.dismissSheet('privacy-consent');
  h.auto();
  assert.equal(h.queue.getCurrentSheet(), ids.UNSUPPORTED);
});

test('离开首页移除排队的机型提示，不清空其他队列', () => {
  const h = setup();
  h.queue.requestSheet('privacy-consent');
  h.queue.requestSheet(ids.UNSUPPORTED);
  h.queue.requestSheet(ids.NOT_DETECTED);
  h.blur();
  assert.equal(h.queue.getCurrentSheet(), 'privacy-consent');
  h.queue.dismissSheet();
  assert.equal(h.queue.getCurrentSheet(), null);
});

test('新增当前机型的异步检测晚到登录页时不会弹窗或创建草稿', async () => {
  const h = setup();
  let resolve;
  let focused = true;
  const pending = new Promise(done => { resolve = done; });
  Object.assign(h.context, { currentDeviceModel: 'test', navigation: { isFocused: () => focused },
    resolveSupportedDeviceWithTimeout: () => pending, setCreatingDraft: () => {},
    createDraftFromSupportedDevice: () => assert.fail('不能创建草稿'),
    handleHomeDraftCreated: () => {}, hydrateDraftTabs: () => {}, showToast: () => assert.fail('不应提示错误') });
  const handler = h.run('(' + add.initializer.getText(screen) + ')');
  const result = handler();
  focused = false;
  resolve({ status: 'unsupported' });
  await result;
  assert.equal(h.queue.getCurrentSheet(), null);
});
