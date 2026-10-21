import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deferred, hookHarness, interactionQueue, settle } from '../test-utils/hook-harness.mjs';

/** 检查点只覆盖生产 effect 的调度门禁；保存事务详见 workspace-save.test.mjs。 */
function setup() {
  const queue = interactionQueue();
  const listeners = new Set();
  const calls = [];
  const appState = { currentState: 'active', addEventListener: (_, callback) => {
    listeners.add(callback); return { remove: () => listeners.delete(callback) };
  } };
  const images = { renderedPreviewUri: 'latest', previewForegroundTextureUri: 'fg' };
  const options = { isDualMode: false,
    captureDraftPreviewImages: async () => { calls.push('capture'); return images; },
    saveNow: async () => { calls.push('save'); return { exports: images }; },
    checkpoint: { hasEditableContent: true, nativePickerActiveRef: { current: false },
      previewOpeningRef: { current: false }, submitting: false, leaving: false } };
  const harness = hookHarness(new URL('./use-workspace-save.ts', import.meta.url), 'useWorkspaceSave', {
    'react-native': { AppState: appState, InteractionManager: queue },
    '@/features/diy/export/temporary-files': { releaseDiyTemporaryExportFiles: () => {} },
    '@/api': { debugLog: () => {} },
    '../export/use-diy-export': { SAVE_EXPORT_MAX_ATTEMPTS: 2, SAVED_EXPORT_CAPTURE_RESULT: 'tmpfile',
      waitBeforeExportRetry: async () => {} },
  });
  const emit = (state) => { appState.currentState = state; [...listeners].forEach((callback) => callback(state)); };
  return { ...harness, render: () => harness.render(options), queue, calls, listeners, options, emit };
}

test('后台仅标记，active 等交互结束再保存，不重复订阅或排队', async () => {
  const h = setup();
  h.render(); h.render();
  assert.equal(h.listeners.size, 2); // 请求取消与恢复检查点各持有稳定订阅。
  h.emit('inactive'); h.emit('background');
  assert.equal(h.calls.length, 0);
  h.emit('active'); h.emit('active');
  assert.equal(h.queue.tasks.length, 1);
  assert.equal(h.calls.length, 0);
  h.queue.tasks[0].callback();
  await settle();
  assert.deepEqual(h.calls, ['capture', 'save']);
  h.emit('active');
  assert.equal(h.queue.tasks.length, 1);
});

test('原生选图导致的后台不创建检查点；无内容/提交/离开/预览时也不创建', () => {
  for (const key of ['picker', 'empty', 'submitting', 'leaving', 'preview']) {
    const h = setup();
    const checkpoint = h.options.checkpoint;
    if (key === 'picker') checkpoint.nativePickerActiveRef.current = true;
    if (key === 'empty') checkpoint.hasEditableContent = false;
    if (key === 'submitting') checkpoint.submitting = true;
    if (key === 'leaving') checkpoint.leaving = true;
    if (key === 'preview') checkpoint.previewOpeningRef.current = true;
    h.render(); h.emit('background');
    checkpoint.nativePickerActiveRef.current = checkpoint.previewOpeningRef.current = false;
    checkpoint.hasEditableContent = true;
    checkpoint.submitting = checkpoint.leaving = false;
    h.render(); h.emit('active');
    assert.equal(h.queue.tasks.length, 0, key);
  }
});

test('恢复前进入提交忙状态：保留 pending，解除后再排队保存', async () => {
  const h = setup();
  h.render(); h.emit('background');
  h.options.checkpoint.submitting = true;
  h.render(); h.emit('active');
  assert.equal(h.queue.tasks.length, 0);
  h.options.checkpoint.submitting = false;
  h.render();
  assert.equal(h.queue.tasks.length, 1);
  h.queue.tasks[0].callback();
  await settle();
  assert.deepEqual(h.calls, ['capture', 'save']);
});

test('排队后 ref 门禁变化：执行前再次检查且保留检查点', async () => {
  const h = setup();
  h.render(); h.emit('background'); h.emit('active');
  h.options.checkpoint.previewOpeningRef.current = true;
  h.queue.tasks[0].callback();
  await settle();
  assert.equal(h.calls.length, 0);
  h.options.checkpoint.previewOpeningRef.current = false;
  h.emit('active');
  h.queue.tasks[1].callback();
  await settle();
  assert.deepEqual(h.calls, ['capture', 'save']);
});

test('再次后台/忙状态重渲染/卸载取消排队任务，即便旧回调晚到也不保存', async () => {
  for (const reason of ['background', 'busy', 'unmount']) {
    const h = setup();
    h.render(); h.emit('background'); h.emit('active');
    const old = h.queue.tasks[0];
    if (reason === 'background') { h.emit('background'); h.emit('active'); }
    if (reason === 'busy') { h.options.checkpoint.leaving = true; h.render(); }
    if (reason === 'unmount') h.unmount();
    assert.equal(old.cancelled, true);
    old.callback();
    await settle();
    assert.equal(h.calls.length, 0, reason);
    if (reason === 'unmount') assert.equal(h.listeners.size, 0);
    if (reason === 'background') {
      h.queue.tasks[1].callback();
      await settle();
      assert.deepEqual(h.calls, ['capture', 'save']);
    }
  }
});


test('后台或卸载取消正在截图的保存，晚到成图不得进入 saveNow', async () => {
  for (const reason of ['background', 'unmount']) {
    const h = setup();
    const pending = deferred();
    h.options.captureDraftPreviewImages = () => pending.promise;
    const saving = h.render().handleSave({ showLoading: false });
    if (reason === 'background') { h.emit('background'); h.emit('active'); }
    else h.unmount();
    pending.resolve({ renderedPreviewUri: 'late', printImg1Uri: 'late-print' });
    assert.equal(await saving, null);
    assert.equal(h.calls.length, 0);
  }
});
