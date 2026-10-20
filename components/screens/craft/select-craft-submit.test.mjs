/** 执行首页生产提交回调，替换登录/导航边界；不模拟设备交互。 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = ts.createSourceFile('screen.tsx', readFileSync(new URL('./select-craft-screen.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const callbacks = new Map();
function visit(node) {
  if (ts.isVariableDeclaration(node) && ['handleContinueSubmit', 'handleOpenSubmitConfirm'].includes(node.name.getText(source))) {
    callbacks.set(node.name.getText(source), node.initializer.getText(source));
  }
  ts.forEachChild(node, visit);
}
visit(source);
function setup(overrides = {}) {
  const routes = [], returns = [], toasts = [], confirmations = [];
  const context = { useCallback: fn => fn, currentDraftId: 'draft with space', currentReturnTo: '/home',
    homeSubmitInFlightRef: { current: false }, currentDraftIdRef: { current: 'draft with space' },
    hasGeneratedPrintImages: false, submitting: false, diySummary: { hasForegroundContent: false },
    previewModelAssets: { craftMode: 'dual' },
    requireLogin: value => { returns.push(value); return true; }, getAccessToken: () => 'token',
    router: { push: value => routes.push(value), replace: value => routes.push(value) },
    loadDiyDraft: async () => ({}), getReusablePrintExports: () => context.hasGeneratedPrintImages ? {} : null,
    isDiyExportFileAvailable: () => true, handoffDiyDraftPreview: () => {},
    setSubmitting: () => {}, debugLog: () => {}, showToast: value => toasts.push(value),
    setMissingForegroundConfirmVisible: value => confirmations.push(value), ...overrides };
  for (const [name, code] of callbacks) context[name] = vm.runInNewContext(ts.transpileModule(`(${code})`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return { context, routes, returns, toasts, confirmations };
}

test('首页未生成印刷图时复用工作区导出，登录回跳保留提交意图', async () => {
  const h = setup();
  await h.context.handleContinueSubmit();
  assert.equal(h.returns[0], '/diy-editor?draftId=draft%20with%20space&submitOnReady=1');
  assert.deepEqual(JSON.parse(JSON.stringify(h.routes[0])), { pathname: '/diy-editor', params: { draftId: 'draft with space', submitOnReady: '1' } });
  const guest = setup({ requireLogin: () => false });
  await guest.context.handleContinueSubmit();
  assert.equal(guest.routes.length, 0);
  const expired = setup({ getAccessToken: () => null });
  await expired.context.handleContinueSubmit();
  assert.equal(expired.routes[0].params.returnTo, '/diy-editor?draftId=draft%20with%20space&submitOnReady=1');
});

test('版本匹配且文件存在直接进入订单确认；普通保存后的缺前景确认只由工作区处理', async () => {
  const old = setup({ hasGeneratedPrintImages: true });
  await old.context.handleContinueSubmit();
  assert.equal(old.routes[0].pathname, '/order-confirm');
  const fresh = setup();
  fresh.context.handleOpenSubmitConfirm();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(fresh.routes[0].pathname, '/diy-editor');
  assert.equal(fresh.confirmations.length, 0);
  old.context.handleOpenSubmitConfirm();
  assert.deepEqual(old.confirmations, [true]);
});

test('首页导航失败释放 loading 并提示，可重试', async () => {
  const busy = [];
  const h = setup({ router: { push: () => { throw new Error('navigation failed'); } }, setSubmitting: value => busy.push(value) });
  await h.context.handleContinueSubmit();
  assert.deepEqual(busy, [true, false]);
  assert.deepEqual(h.toasts, ['提交失败，请稍后重试']);
});

test('首页展示的旧摘要不能绕过最新草稿与文件检查', async () => {
  const h = setup({ hasGeneratedPrintImages: true, getReusablePrintExports: () => null });
  await h.context.handleContinueSubmit();
  assert.equal(h.routes[0].pathname, '/diy-editor');
});

test('首页提交等待最新文件检查时同步拦截重复点击，切换草稿取消旧导航', async () => {
  let resolve;
  const pending = new Promise(done => { resolve = done; });
  const h = setup({ loadDiyDraft: () => pending });
  const first = h.context.handleContinueSubmit();
  await h.context.handleContinueSubmit();
  assert.equal(h.routes.length, 0);
  h.context.currentDraftIdRef.current = 'another-draft';
  resolve({}); await first;
  assert.equal(h.routes.length, 0);
  assert.equal(h.context.homeSubmitInFlightRef.current, false);
});
