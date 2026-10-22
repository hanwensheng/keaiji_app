import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deferred, hookHarness, settle } from '../test-utils/hook-harness.mjs';

function setup() {
  const calls = [];
  const routes = [];
  const released = [];
  const toasts = [];
  const logs = [];
  const images = { renderedPreviewUri: 'latest', printImg1Uri: 'bg', printImg2Uri: 'fg' };
  const options = { draft: { scenes: { background: { elements: [{ visible: true }] }, foreground: { elements: [{ visible: true }] } } },
    getCurrentDraft: () => options.draft, mode: 'dual', isDualMode: true,
    hasEditableContent: true, leaving: false, submitting: false,
    setSubmitting: (value) => { options.submitting = value; },
    closeAllEditorPopups: () => calls.push('close'),
    captureOrderPrintImagesForSubmit: async () => { calls.push('capture'); return images; },
    submitDraft: async (input) => {
      assert.equal(JSON.stringify(input), JSON.stringify(images)); calls.push('save'); return { draftId: 'draft-id' };
    },
    router: { replace: (route) => { calls.push('route'); routes.push(route); } } };
  const boundary = { waitForNextFrame: async () => { calls.push('frame'); } };
  const harness = hookHarness(new URL('./use-workspace-submit.ts', import.meta.url), 'useWorkspaceSubmit', {
    '../export/use-diy-export': boundary,
    '@/features/diy/export/temporary-files': { releaseDiyTemporaryExportFiles: uris => released.push(...uris.filter(Boolean)) },
    '@/components/ui/toast-service': { showGlobalToast: (message) => toasts.push(message) },
    '@/api': { case3dTrace: () => {}, debugLog: (...args) => logs.push(args) },
  });
  return { ...harness, render: () => harness.render(options), options, boundary, calls, routes, toasts, logs, images, released };
}

test('首页成功交由调用方导航，失败和空设计通知调用方解除锁', async () => {
  const h = setup();
  const submitted = [];
  let failures = 0;
  h.options.onSubmitted = id => submitted.push(id);
  h.options.onFailure = () => failures++;
  await h.render().handleSubmit();
  assert.deepEqual(submitted, ['draft-id']);
  assert.equal(h.routes.length, 0);
  assert.equal(failures, 0);
  const failed = setup();
  failed.options.onFailure = () => failures++;
  failed.options.captureOrderPrintImagesForSubmit = async () => { throw new Error('capture'); };
  await failed.render().handleSubmit();
  assert.equal(failures, 1);
  assert.equal(failed.options.submitting, false);
  failed.options.hasEditableContent = false;
  failed.render().handleRequestSubmit();
  assert.equal(failures, 2);
});

test('首页自动提交缺前景先确认，取消不截图，确认继续只交回首页一次', async () => {
  const h = setup();
  h.options.draft.draftId = 'home';
  h.options.autoSubmitDraftId = 'home';
  h.options.draft.scenes.foreground.elements = [];
  const submitted = [];
  h.options.onSubmitted = id => submitted.push(id);
  h.render();
  await settle();
  assert.equal(h.render().missingScene, 'foreground');
  assert.ok(!h.calls.includes('capture'));
  h.render().setMissingScene(null);
  h.render();
  await settle();
  assert.ok(!h.calls.includes('capture'));
  h.render().handleRequestSubmit();
  await h.render().handleSubmit();
  assert.deepEqual(submitted, ['draft-id']);
  assert.equal(h.routes.length, 0);
});

test('首页提交仅在指定草稿加载完成后执行一次，失败不自动循环且可手动重试', async () => {
  const h = setup();
  h.options.autoSubmitDraftId = 'requested';
  h.render();
  assert.equal(h.calls.length, 0);
  h.options.draft.draftId = 'other';
  h.render();
  assert.equal(h.calls.length, 0);
  h.options.draft.draftId = 'requested';
  h.options.captureOrderPrintImagesForSubmit = async () => { h.calls.push('capture'); throw new Error('native failed'); };
  h.render();
  await settle();
  assert.equal(h.toasts.length, 1);
  h.render(); h.render();
  await settle();
  assert.equal(h.calls.filter(call => call === 'capture').length, 1);
  h.options.captureOrderPrintImagesForSubmit = async () => h.images;
  await h.render().handleSubmit();
  assert.equal(h.routes.length, 1);
});

test('提交空设计阻断、忙时阻断，双层缺前景可取消或确认继续', async () => {
  const h = setup();
  h.options.hasEditableContent = false;
  h.render().handleRequestSubmit();
  assert.equal(h.toasts.length, 1);
  h.options.hasEditableContent = true;
  h.options.leaving = true;
  h.render().handleRequestSubmit();
  assert.equal(h.calls.length, 0);
  h.options.leaving = false;
  h.options.draft.scenes.foreground.elements = [];
  h.render().handleRequestSubmit();
  assert.equal(h.render().missingScene, 'foreground');
  h.render().setMissingScene(null);
  assert.equal(h.render().missingScene, null);
  assert.ok(!h.calls.includes('capture'));
  h.render().handleRequestSubmit();
  await h.render().handleSubmit();
  assert.equal(h.routes.length, 1);
});

test('提交按等帧/最新截图/保存/轻参数导航顺序，同帧重复点击只启动一次', async () => {
  const h = setup();
  const frame = deferred();
  h.boundary.waitForNextFrame = () => { h.calls.push('frame'); return frame.promise; };
  const hook = h.render();
  const first = hook.handleSubmit();
  await hook.handleSubmit();
  assert.deepEqual(h.calls, ['close', 'frame']);
  assert.equal(h.options.submitting, true);
  frame.resolve();
  await first;
  assert.deepEqual(h.calls, ['close', 'frame', 'capture', 'save', 'route']);
  assert.equal(JSON.stringify(h.routes[0]), JSON.stringify({ pathname: '/order-confirm', params: { draftId: 'draft-id' } }));
  assert.equal(h.options.submitting, true, '导航完成前保持遮罩和重复点击锁');
});

test('提交截图失败/保存失败按阶段提示并释放锁，允许重试', async () => {
  for (const stage of ['capture', 'save']) {
    const h = setup();
    if (stage === 'capture') h.options.captureOrderPrintImagesForSubmit = async () => { throw new Error('capture'); };
    else h.options.submitDraft = async () => null;
    await h.render().handleSubmit();
    assert.equal(h.logs[0][2].stage, stage);
    assert.equal(h.toasts[0], stage === 'capture' ? '成品生成失败，请返回编辑页重试' : '设计保存失败，请稍后重试');
    assert.equal(h.options.submitting, false);
    assert.equal(h.routes.length, 0);
    await h.render().handleSubmit();
    assert.equal(h.toasts.length, 2);
  }
});

for (const stage of ['frame', 'capture', 'save']) {
  test('提交在 ' + stage + ' 阶段卸载，不再启动后续写入/提示/导航', async () => {
    const h = setup();
    const gate = deferred();
    if (stage === 'frame') h.boundary.waitForNextFrame = () => gate.promise;
    if (stage === 'capture') h.options.captureOrderPrintImagesForSubmit = () => gate.promise;
    if (stage === 'save') h.options.submitDraft = () => gate.promise;
    const pending = h.render().handleSubmit();
    await settle();
    h.unmount();
    gate.resolve(stage === 'save' ? { draftId: 'saved' } : h.images);
    await pending;
    assert.equal(h.routes.length, 0);
    assert.equal(h.toasts.length, 0);
    if (stage !== 'save') assert.ok(!h.calls.includes('save'));
    if (stage === 'frame') assert.ok(!h.calls.includes('capture'));
    assert.deepEqual(h.released, stage === 'frame' ? [] : ['latest', 'bg', 'fg']);
  });
}


test('提交展示实际导出阶段，保存阶段在写盘前出现', async () => {
  const h = setup();
  const pending = deferred();
  let advance;
  h.options.captureOrderPrintImagesForSubmit = callback => { advance = callback; return pending.promise; };
  const task = h.render().handleSubmit();
  await settle();
  assert.equal(h.render().submitExportStage, 'prepare');
  advance('background');
  assert.equal(h.render().submitExportStage, 'background');
  advance('foreground');
  assert.equal(h.render().submitExportStage, 'foreground');
  pending.resolve(h.images);
  await task;
  assert.equal(h.render().submitExportStage, 'save');
});

for (const failure of [false, true]) test('提交' + (failure ? '失败' : '成功') + '后释放本次临时成图，复用持久文件由清理边界保护', async () => {
  const h = setup();
  h.options.submitDraft = async () => {
    assert.equal(h.released.length, 0);
    if (failure) throw new Error('save failed');
    return { draftId: 'draft-id' };
  };
  await h.render().handleSubmit();
  assert.deepEqual(h.released, ['latest', 'bg', 'fg']);
});

for (const fromHome of [false, true]) {
  test((fromHome ? '首页' : '编辑器') + '缺背景先确认，取消不导出，确认按透明背景继续一次', async () => {
    const h = setup();
    h.options.draft.scenes.background.elements = [{ visible: false }];
    const submitted = [];
    if (fromHome) {
      h.options.draft.draftId = 'home';
      h.options.autoSubmitDraftId = 'home';
      h.options.onSubmitted = id => submitted.push(id);
      h.render();
      await settle();
    } else h.render().handleRequestSubmit();
    assert.equal(h.render().missingScene, 'background');
    assert.ok(!h.calls.includes('capture'));
    assert.equal(h.routes.length, 0);
    h.render().setMissingScene(null);
    h.render(); await settle();
    assert.ok(!h.calls.includes('capture'));
    assert.equal(h.options.draft.scenes.foreground.elements.length, 1);
    h.render().handleRequestSubmit();
    const hook = h.render();
    await Promise.all([hook.handleSubmit(), hook.handleSubmit()]);
    assert.equal(h.calls.filter(call => call === 'capture').length, 1);
    assert.equal(h.render().missingScene, null);
    assert.equal(fromHome ? submitted.length : h.routes.length, 1);
  });
}

test('双层完整和单层有前景直接提交；完全空白仍阻断', async () => {
  for (const isDualMode of [true, false]) {
    const h = setup();
    h.options.isDualMode = isDualMode;
    if (!isDualMode) h.options.draft.scenes.background.elements = [];
    h.render().handleRequestSubmit(); await settle();
    assert.equal(h.render().missingScene, null);
    assert.equal(h.routes.length, 1);
  }
  const empty = setup();
  empty.options.draft.scenes.background.elements = [];
  empty.options.draft.scenes.foreground.elements = [];
  empty.options.hasEditableContent = false;
  empty.render().handleRequestSubmit();
  assert.equal(empty.render().missingScene, null);
  assert.ok(!empty.calls.includes('capture'));
  assert.equal(empty.toasts[0], '请先添加设计图，再提交制作');
});
