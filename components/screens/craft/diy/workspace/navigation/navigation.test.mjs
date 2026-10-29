import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deferred, hookHarness, interactionQueue, settle } from '../test-utils/hook-harness.mjs';

import { loadDiyModule } from '../test-utils/diy-modules.mjs';
const { createExportSignature } = loadDiyModule('@/features/diy/export/snapshot');
const realSession = loadDiyModule('@/features/diy/preview/session');
const queries = loadDiyModule('@/features/diy/document/queries');
const makeImages = draft => ({ imageUri: 'latest', backgroundTextureUri: 'background',
  foregroundTextureUri: draft.activeScene === 'background' ? undefined : 'foreground', activeScene: draft.activeScene,
  draft: structuredClone(draft), expectedExportSignature: createExportSignature(draft) });
const makeDraft = () => ({ activeScene: 'foreground', product: { craftMode: 'dual', caseModelGlbUri: 'model' },
  scenes: { background: { elements: [{ visible: true }] }, foreground: { elements: [{ visible: true }] } } });

function previewSetup() {
  const queue = interactionQueue();
  const toasts = [];
  const routes = [];
  const sessions = [];
  const captures = [];
  const options = { draft: makeDraft(), getCurrentDraft: () => options.draft,
    router: { push: (route) => routes.push(route) }, closeAllEditorPopups: () => {},
    isDualMode: true, workspaceMode: 'overview',
    capturePreviewTextures: async (params) => { captures.push(params); return makeImages(options.draft); } };
  const sessionBoundary = {
    buildDiyPreviewTextures: realSession.buildDiyPreviewTextures,
    deletePreviewSession: () => {},
    createPreviewSession: (session) => { sessions.push(session); return 'session-id'; },
  };
  const released = [];
  const appListeners = new Set();
  const backListeners = new Set();
  const harness = hookHarness(new URL('./use-workspace-preview.ts', import.meta.url), 'useWorkspacePreview', {
    '@/features/diy/export/snapshot': { createExportSignature },
    '@/features/diy/export/temporary-files': { releaseDiyTemporaryExportFiles: uris => uris.filter(Boolean).forEach(uri => released.push(uri)) },
    'react-native': { Platform: { OS: 'android' }, InteractionManager: queue,
      AppState: { addEventListener: (_, listener) => { appListeners.add(listener); return { remove: () => appListeners.delete(listener) }; } },
      BackHandler: { addEventListener: (_, listener) => { backListeners.add(listener); return { remove: () => backListeners.delete(listener) }; } } },
    '@/api': { case3dElapsedMs: () => 0, case3dTrace: () => {}, debugLog: () => {} },
    '@/components/ui/toast-service': { showGlobalToast: (message) => toasts.push(message) },
    '@/features/diy/document/queries': queries,
    '@/features/diy/preview/session': sessionBoundary,
  });
  return { ...harness, render: () => harness.render(options), queue, options, toasts, routes, sessions, captures, sessionBoundary, released, appListeners, backListeners };
}

test('无模型的 Mate 80/90 草稿不能从总览或精调进入 360 预览', async () => {
  for (const modelName of ['Mate 80', 'Mate 90']) {
    for (const modelUri of [undefined, '', '   ']) {
      const h = previewSetup();
      // 当前草稿引用优先于 render 快照，避免切换到无模型机型后仍打开旧模型。
      const hook = h.render();
      h.options.draft = makeDraft();
      h.options.draft.product.modelName = modelName;
      h.options.draft.product.caseModelGlbUri = modelUri;
      await hook.handleOpenPreview();
      assert.equal(h.queue.tasks.length, 0);
      assert.equal(h.captures.length, 0);
      assert.equal(h.sessions.length, 0);
      assert.equal(h.routes.length, 0);
      assert.equal(h.render().previewing, false);
      h.unmount();
    }
  }
});

test('预览空内容门禁；同帧重复点击只排一次，使用最新截图且路由仅传 sessionId', async () => {
  const h = previewSetup();
  h.options.draft.scenes.background.elements = [];
  h.options.draft.scenes.foreground.elements = [];
  await h.render().handleOpenPreview();
  assert.equal(h.toasts[0], '请先添加设计图');
  assert.equal(h.queue.tasks.length, 0);
  h.options.draft = makeDraft();
  const hook = h.render();
  await hook.handleOpenPreview();
  await hook.handleOpenPreview();
  assert.equal(h.queue.tasks.length, 1);
  h.queue.tasks[0].callback();
  await settle();
  assert.equal(h.captures[0].activeScene, 'foreground');
  assert.equal(h.captures[0].isCancelled(), false);
  assert.equal(h.sessions[0].imageUri, 'latest');
  assert.equal(h.sessions[0].foregroundTextureUri, 'foreground');
  assert.equal(JSON.stringify(h.routes[0]), JSON.stringify({ pathname: '/design-preview', params: { sessionId: 'session-id' } }));
  assert.equal(h.render().previewing, false);
});

test('总览和精调均传活动场景：背景预览只取背景，前景保留双层', async () => {
  for (const workspaceMode of ['overview', 'fine-editor']) {
    for (const activeScene of ['background', 'foreground']) {
      const h = previewSetup();
      h.options.workspaceMode = workspaceMode;
      h.options.draft.activeScene = activeScene;
      await h.render().handleOpenPreview();
      h.queue.tasks[0].callback(); await settle();
      assert.equal(h.captures[0].activeScene, activeScene);
      assert.equal(h.sessions[0].backgroundTextureUri, 'background');
      assert.equal(h.sessions[0].foregroundTextureUri, activeScene === 'background' ? undefined : 'foreground');
      assert.equal(h.sessions[0].imageUri, 'latest');
      h.unmount();
    }
  }
});

test('预览失焦后，排队的旧任务不截图、不跳转', async () => {
  const h = previewSetup();
  await h.render().handleOpenPreview();
  h.blur();
  h.queue.tasks[0].callback();
  await settle();
  assert.equal(h.captures.length, 0);
  assert.equal(h.routes.length, 0);
});

test('预览截图中失焦再返回：旧任务不得释放新任务锁或生成会话', async () => {
  const h = previewSetup();
  const first = deferred();
  const second = deferred();
  let count = 0;
  h.options.capturePreviewTextures = () => (++count === 1 ? first.promise : second.promise);
  await h.render().handleOpenPreview();
  h.queue.tasks[0].callback();
  h.blur();
  h.focus();
  await h.render().handleOpenPreview();
  h.queue.tasks[1].callback();
  first.resolve(makeImages(h.options.draft));
  await settle();
  assert.equal(h.routes.length, 0);
  assert.equal(h.render().previewOpeningRef.current, true);
  await h.render().handleOpenPreview();
  assert.equal(h.queue.tasks.length, 2);
  second.resolve(makeImages(h.options.draft));
  await settle();
  assert.equal(h.routes.length, 1);
});

test('预览截图失败即提示解锁，即使存在旧保存图也不使用旧纹理', async () => {
  for (const fallback of [false, true]) {
    const h = previewSetup();
    if (fallback) Object.assign(h.options.draft, { renderedPreviewUri: 'saved', printImg1Uri: 'saved-print' });
    h.options.capturePreviewTextures = async () => { throw new Error('capture'); };
    await h.render().handleOpenPreview();
    h.queue.tasks[0].callback();
    await settle();
    assert.equal(h.routes.length, 0);
    assert.equal(h.toasts.length, 1);
    assert.equal(h.sessions.length, 0);
    assert.equal(h.render().previewOpeningRef.current, false);
  }
});

test('预览会话构建失败解锁可重试，不跳转', async () => {
  const h = previewSetup();
  h.sessionBoundary.createPreviewSession = () => { throw new Error('session'); };
  await h.render().handleOpenPreview();
  h.queue.tasks[0].callback();
  await settle();
  assert.equal(h.toasts.length, 1);
  assert.equal(h.routes.length, 0);
  assert.equal(h.render().previewOpeningRef.current, false);
  await h.render().handleOpenPreview();
  assert.equal(h.queue.tasks.length, 2);
});

test('精调预览保留单/双层磁环契约，只有单层添加环下纹理标记', async () => {
  for (const isDualMode of [true, false]) {
    const h = previewSetup();
    Object.assign(h.options, { isDualMode, workspaceMode: 'fine-editor' });
    Object.assign(h.options.draft.product, { caseRingImageUri: 'ring', materialVariantKey: 'MAG-SAFE' });
    await h.render().handleOpenPreview();
    h.queue.tasks[0].callback();
    await settle();
    assert.equal(h.sessions[0].ringTextureUri, 'ring');
    assert.equal(h.sessions[0].foregroundTextureUnderRing, isDualMode ? undefined : true);
    assert.equal(h.sessions[0].modelUrl, 'model');
  }
});


test('预览等待或截图期间进入后台：旧任务取消、临时图释放且不跳转', async () => {
  for (const stage of ['waiting', 'capture']) {
    const h = previewSetup();
    const pending = deferred();
    h.options.capturePreviewTextures = () => pending.promise;
    await h.render().handleOpenPreview();
    assert.equal([...h.backListeners][0](), true, '生成期间系统返回被消费');
    if (stage === 'capture') h.queue.tasks[0].callback();
    h.appListeners.forEach(fn => fn('background'));
    if (stage === 'waiting') {
      assert.equal(h.queue.tasks[0].cancelled, true);
      h.queue.tasks[0].callback();
    }
    pending.resolve(makeImages(h.options.draft));
    await settle();
    assert.equal(h.routes.length, 0);
    assert.equal(h.render().previewing, false);
    if (stage === 'capture') assert.deepEqual(h.released, ['latest', 'background', 'foreground']);
    assert.equal([...h.backListeners][0](), false);
  }
});

test('截图返回到导航之间版本变化，报错并释放临时图；创建会话失败也释放', async () => {
  for (const stage of ['edit', 'session']) {
    const h = previewSetup();
    if (stage === 'edit') h.options.capturePreviewTextures = async () => {
      const images = makeImages(h.options.draft);
      h.options.draft.product.modelName = 'changed';
      return images;
    };
    else h.sessionBoundary.createPreviewSession = () => { throw new Error('create'); };
    await h.render().handleOpenPreview();
    h.queue.tasks[0].callback();
    await settle();
    assert.equal(h.routes.length, 0);
    assert.equal(h.toasts.length, 1);
    assert.deepEqual(h.released, ['latest', 'background', 'foreground']);
    assert.equal(h.render().previewOpeningRef.current, false);
  }
});


test('提交/离开等忙状态禁止启动预览，不创建队列与会话', async () => {
  const h = previewSetup();
  h.options.blocked = true;
  await h.render().handleOpenPreview();
  assert.equal(h.queue.tasks.length, 0);
  assert.equal(h.render().previewing, false);
});

function leaveSetup({ platform = 'android', ...overrides } = {}) {
  const calls = [];
  const toasts = [];
  const listeners = new Set();
  const options = { router: { canGoBack: () => true, back: () => calls.push('back'), replace: (path) => calls.push(path) },
    handleSave: async () => { calls.push('save'); return {}; },
    closeAllEditorPopups: () => calls.push('close'), closeTool: () => calls.push('tool'),
    selectElement: (value) => { assert.equal(value, undefined); calls.push('selection'); },
    hasUnsavedChanges: true, hasEditorLayers: true, hasEditableContent: true, workspaceMode: 'fine-editor',
    setWorkspaceMode: (mode) => calls.push(mode), submitting: false, leaving: false, fineEditorConfirming: false,
    setLeaving: (value) => { options.leaving = value; },
    setFineEditorConfirming: (value) => { options.fineEditorConfirming = value; }, ...overrides };
  const harness = hookHarness(new URL('./use-workspace-leave.ts', import.meta.url), 'useWorkspaceLeave', {
    'react-native': { Platform: { OS: platform }, BackHandler: { addEventListener: (_, callback) => {
      listeners.add(callback); return { remove: () => listeners.delete(callback) };
    } } },
    '@/api': { debugLog: () => {} },
    '@/components/ui/toast-service': { showGlobalToast: (message) => toasts.push(message) },
    '../export/use-diy-export': { waitForNextFrame: async () => { calls.push('frame'); } },
  });
  return { ...harness, render: () => harness.render(options), calls, options, toasts, listeners };
}

test('精调先保存再清工具/选中回总览；隐藏图层也保存，无图层不保存', async () => {
  for (const hasEditorLayers of [true, false]) {
    const h = leaveSetup({ hasEditorLayers });
    await h.render().handleConfirmFineEditor();
    assert.deepEqual(h.calls, [...(hasEditorLayers ? ['save'] : []), 'tool', 'selection', 'overview']);
    assert.equal(h.options.fineEditorConfirming, false);
  }
});

test('精调保存失败保留编辑并提示，忙状态不启动保存', async () => {
  const h = leaveSetup({ handleSave: async () => null });
  await h.render().handleConfirmFineEditor();
  assert.deepEqual(h.calls, []);
  assert.equal(h.toasts.length, 1);
  assert.equal(h.options.fineEditorConfirming, false);
  h.options.submitting = true;
  await h.render().handleConfirmFineEditor();
  assert.equal(h.toasts.length, 1);
});

test('离开有改动只打开确认，取消无写入；无改动直接返回或回首页', () => {
  const h = leaveSetup();
  h.render().handleRequestLeave();
  assert.equal(h.render().leaveConfirmVisible, true);
  h.render().setLeaveConfirmVisible(false);
  assert.equal(h.render().leaveConfirmVisible, false);
  assert.deepEqual(h.calls, ['close']);
  h.options.hasUnsavedChanges = false;
  h.render().handleRequestLeave();
  assert.equal(h.calls.at(-1), 'back');
  h.options.router.canGoBack = () => false;
  h.render().handleRequestLeave();
  assert.equal(h.calls.at(-1), '/home');
});

test('离开确认等待帧后保存，成功才导航；失败解锁留页；无可见内容不保存', async () => {
  for (const hasEditableContent of [true, false]) {
    const h = leaveSetup({ hasEditableContent });
    await h.render().handleConfirmLeave();
    assert.deepEqual(h.calls, ['frame', ...(hasEditableContent ? ['save'] : []), 'back']);
  }
  const h = leaveSetup({ handleSave: async () => null });
  await h.render().handleConfirmLeave();
  assert.deepEqual(h.calls, ['frame']);
  assert.equal(h.options.leaving, false);
});

test('Android 返回按模式分派且失焦移除监听，iOS 不注册', async () => {
  const h = leaveSetup();
  h.render();
  assert.equal([...h.listeners][0](), true);
  await settle();
  assert.ok(h.calls.includes('overview'));
  h.options.workspaceMode = 'overview';
  h.render();
  assert.equal(h.listeners.size, 1);
  [...h.listeners][0]();
  assert.equal(h.render().leaveConfirmVisible, true);
  h.blur();
  assert.equal(h.listeners.size, 0);
  h.focus();
  assert.equal(h.listeners.size, 1);
  h.unmount();
  assert.equal(h.listeners.size, 0);
  const ios = leaveSetup({ platform: 'ios' });
  ios.render();
  assert.equal(ios.listeners.size, 0);
});

test('总览和精调删除背景后，前景仍能生成含磁环的 360 会话', async () => {
  for (const workspaceMode of ['overview', 'fine-editor']) {
    const h = previewSetup();
    h.options.workspaceMode = workspaceMode;
    h.options.draft.scenes.background.elements = [];
    Object.assign(h.options.draft.product, { caseRingImageUri: 'ring', materialVariantKey: 'mag-safe' });
    await h.render().handleOpenPreview();
    assert.equal(h.queue.tasks.length, 1);
    h.queue.tasks[0].callback(); await settle();
    assert.equal(h.toasts.length, 0);
    assert.equal(h.routes.length, 1);
    assert.equal(h.sessions[0].foregroundTextureUri, 'foreground');
    assert.equal(h.sessions[0].ringTextureUri, 'ring');
    assert.equal(h.sessions[0].backgroundLayerOpacity, 1);
  }
});
