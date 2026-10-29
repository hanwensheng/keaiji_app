import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';

test('支付前后及重开首页均保留全部草稿工作区、顺序和品牌信息', async () => {
  const source = readFileSync(new URL('./select-craft-screen.tsx', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('screen.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let declaration;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'hydrateDraftTabs') declaration = node;
    ts.forEachChild(node, visit);
  }
  visit(ast);
  const items = ['pending', 'paid', 'received', 'completed'].map(draftId => ({
    draftId, brandName: '品牌', brandLogoUri: 'https://example.com/logo.png',
  }));
  let orders = [];
  const context = {
    useCallback: fn => fn, readDiyDraftIndex: async () => items,
    loadCachedOrderRecords: async () => orders,
    params: {}, preserveSubmittedDraft: false, getSingleParam: value => value,
    setDraftTabDetails: details => { context.details = details; },
  };
  const code = ts.transpileModule('{ const ' + declaration.getText(ast) + '; globalThis.hydrate = hydrateDraftTabs; }', {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  for (const status of ['pending-payment', 'pending-shipment', 'pending-receive', 'completed']) {
    orders = items.map(item => ({ status, product: { draftId: item.draftId } }));
    runInNewContext(code, context);
    const result = await context.hydrate();
    assert.deepEqual(Array.from(result.pendingDraftItems, item => item.draftId), items.map(item => item.draftId));
    assert.equal(context.details.paid.brandLogoUri, items[1].brandLogoUri);
  }
});

// 执行首页真实恢复回调；替换目录/存储边界，手动控制返回与失焦时序。
function harness(initialParams = {}) {
  const source = readFileSync(new URL('./select-craft-screen.tsx', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('screen.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const nodes = [];
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ['hydrateDraft', 'runHydrateDraft'].includes(node.name.getText(ast))) {
      nodes.push('const ' + node.getText(ast) + ';');
    }
    if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useFocusEffect' &&
      node.getText(ast).includes('void runHydrateDraftRef.current()')) nodes.push(node.getText(ast) + ';');
    ts.forEachChild(node, visit);
  }
  visit(ast);
  const state = {}, restoreCalls = [], params = { ...initialParams };
  const draft = id => ({ draftId: id, product: { modelName: '机型 ' + id }, summary: { hasEditorContent: true } });
  const context = {
    params, routeBrand: params.brand, preserveSubmittedDraft: false,
    getSingleParam: value => value,
    useCallback: fn => fn, useFocusEffect: fn => { context.focus = fn; },
    draftHydrationVersionRef: { current: 0 }, currentDraftIdRef: { current: null },
    hasResolvedDraftOnceRef: { current: false }, hydrateDraftPromiseRef: { current: null },
    pendingDraftLoadRef: { current: null }, previewOpeningRef: { current: false },
    runHydrateDraftRef: { current: () => context.run() },
    hydrateDraftTabs: async () => ({ pendingDraftItems: ['A', 'B'].map(id => ({ draftId: id })) }),
    hydrateCatalogOptions: async () => {}, hydrateMyDesigns: async () => {},
    handleHydrateDraftError: () => { state.error = true; },
    activeId: 'A',
    setActiveDiyDraftId: async id => { context.activeId = id; },
    resolveDiyDraftSession: async options => {
      restoreCalls.push(options);
      return context.restore ? context.restore(options) : draft(options.draftId ?? context.activeId);
    },
    router: { setParams: patch => Object.assign(params, patch), replace: () => {} },
  };
  for (const name of new Set(source.match(/\bset[A-Z]\w+/g))) if (!(name in context)) context[name] = value => { state[name] = value; };
  const code = ts.transpileModule(nodes.join('\n') + '\nglobalThis.hydrate = hydrateDraft; globalThis.run = runHydrateDraft;', {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  runInNewContext(code, context);
  return { context, params, state, restoreCalls, draft };
}

test('首页 A 路由恢复后消费参数，编辑 B 返回跟随当前草稿，不被 A 的旧参数覆盖', async () => {
  const h = harness({ draftId: 'A', model: '机型 A', brand: '品牌' });
  await h.context.hydrate();
  assert.equal(h.state.setCurrentDraftId, 'A');
  assert.equal(h.restoreCalls[0].activate, false);
  assert.equal(h.params.draftId, undefined);
  assert.equal(h.params.model, undefined);
  assert.equal(h.params.brand, undefined);
  // React 重渲染后的 routeBrand 来自已消费的 params。
  h.context.routeBrand = undefined;
  h.context.activeId = 'B'; h.context.currentDraftIdRef.current = 'A';
  await h.context.hydrate();
  assert.equal(h.restoreCalls.at(-1).draftId, undefined);
  assert.equal(h.state.setCurrentDraftId, 'B');
  assert.equal(h.state.setActiveHomePrimaryTab, 'craft');
});

test('保留已提交草稿和登录后自动提交的参数不被普通恢复提前清除', async () => {
  for (const submit of [true, false]) {
    const h = harness({ draftId: 'A', ...(submit ? { submitOnReady: '1' } : {}) });
    h.context.preserveSubmittedDraft = !submit;
    await h.context.hydrate();
    assert.equal(h.params.draftId, 'A');
  }
});

test('失焦前请求晚到时不能覆盖返回后的草稿，返回会重新加载且旧失败不清空新状态', async () => {
  for (const rejectOld of [true, false]) {
    const h = harness();
    let resolve, reject;
    const pending = new Promise((yes, no) => { resolve = yes; reject = no; });
    h.context.restore = () => pending;
    const cleanup = h.context.focus();
    await new Promise(done => setImmediate(done));
    const old = h.context.hydrateDraftPromiseRef.current;
    cleanup();
    h.context.restore = () => h.draft('B');
    h.context.focus();
    await h.context.hydrateDraftPromiseRef.current;
    if (rejectOld) reject(new Error('old read failed'));
    else resolve(h.draft('A'));
    await old;
    assert.equal(h.state.setCurrentDraftId, 'B');
    assert.equal(h.state.error, undefined);
    assert.equal(h.context.activeId, 'B', '旧请求也不能写回激活草稿 ID');
  }
});

test('支付后列表返回跨多次恢复保留列表页签，即使当前草稿变化', async () => {
  const h = harness({ tab: 'my-designs', draftId: 'paid', preserveSubmittedDraft: '1' });
  h.context.preserveSubmittedDraft = true;
  await h.context.hydrate();
  assert.equal(h.state.setActiveHomePrimaryTab, 'my-designs');
  assert.equal(h.params.tab, 'my-designs');
  assert.equal(h.params.draftId, undefined);
  assert.equal(h.params.preserveSubmittedDraft, undefined);
  h.context.preserveSubmittedDraft = false;
  h.context.hasResolvedDraftOnceRef.current = true;
  h.context.currentDraftIdRef.current = 'paid';
  h.context.activeId = 'B';
  await h.context.hydrate();
  assert.equal(h.state.setCurrentDraftId, 'B');
  assert.equal(h.state.setActiveHomePrimaryTab, 'my-designs');
  assert.equal(h.params.tab, 'my-designs');
});

test('无可恢复草稿时返回列表，不因旧 draftId replace 首页', async () => {
  const h = harness({ tab: 'my-designs', draftId: 'paid' });
  h.context.restore = async () => null;
  h.context.router.replace = () => assert.fail('返回列表不应重定向');
  await h.context.hydrate();
  assert.equal(h.state.setCurrentDraftId, null);
  assert.equal(h.state.setActiveHomePrimaryTab, 'my-designs');
  assert.equal(h.params.tab, 'my-designs');
});
