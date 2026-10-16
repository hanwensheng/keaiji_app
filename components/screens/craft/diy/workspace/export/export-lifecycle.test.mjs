import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deferred, hookHarness, settle } from '../test-utils/hook-harness.mjs';
import { loadDiyModule } from '../test-utils/diy-modules.mjs';

function setup({ firstCapture, ready = true } = {}) {
  const calls = [], released = [], listeners = new Set(), timers = new Map();
  const draft = loadDiyModule('@/features/diy/document/queries').createEmptyDraft({ modelName: 'test', craftMode: 'dual' });
  const state = { currentState: 'active', addEventListener: (_, fn) => { listeners.add(fn); return { remove: () => listeners.delete(fn) }; } };
  let h, current, serial = 0, timerId = 0, now = 0;
  const render = () => {
    current = h.render({ getCurrentDraft: () => draft, isDualMode: true });
    current.exportCanvasRef.current = { view: 'canvas' };
    current.exportTextureAtlasRef.current = { view: 'atlas' };
    if (ready && current.exportCanvasMounted) current.onExportRenderReadyChange(current.exportRenderId, true);
    return current;
  };
  const deps = {
    'react-native': { AppState: state, Platform: { OS: 'ios' }, PixelRatio: { get: () => 3 } },
    'expo-status-bar': { setStatusBarStyle: () => {} },
    'react-native-view-shot': {
      captureRef: (target, options) => {
        const call = { target, options, snapshot: current.exportDraftSnapshot, size: current.exportCanvasSize, layer: current.exportLayerMode };
        calls.push(call);
        if (firstCapture && calls.length === 1) return firstCapture.promise;
        return Promise.resolve('tmp-' + ++serial);
      },
      releaseCapture: uri => released.push(uri),
    },
    'expo-image-manipulator': {
      SaveFormat: { PNG: 'png' },
      manipulateAsync: async (uri, actions) => ({ uri: uri + '-normalized', width: actions[0].resize.width, height: actions[0].resize.height }),
    },
    '@/api': { case3dElapsedMs: () => 0, case3dTrace: () => {}, debugLog: () => {} },
    '@/features/diy/document/constants': loadDiyModule('@/features/diy/document/constants'),
    '@/features/diy/export/snapshot': loadDiyModule('@/features/diy/export/snapshot'),
    '@/features/diy/export/preview-plan': loadDiyModule('@/features/diy/export/preview-plan'),
    '@/features/factory-composite/constants': { FACTORY_BLEED_EXPORT_PX: 0 },
    '@/features/factory-composite/line-art-size': { resolveLineArtPixelSize: async () => ({ width: 1887, height: 3903 }) },
  };
  h = hookHarness(new URL('./use-diy-export.ts', import.meta.url), 'useDiyExport', deps, {
    Date: { now: () => now },
    requestAnimationFrame: fn => setImmediate(() => { render(); fn(); }),
    setTimeout: (fn, delay) => {
      const id = ++timerId;
      if (delay >= 1000) timers.set(id, { fn, delay });
      else setImmediate(() => { render(); fn(); });
      return id;
    },
    clearTimeout: id => timers.delete(id),
  });
  render();
  return { render, calls, released, timers, draft, unmount: h.unmount,
    changeState: next => { state.currentState = next; listeners.forEach(fn => fn(next)); },
    async until(predicate) { for (let i = 0; i < 100; i++) { if (predicate()) return; await settle(); } assert.fail('未到达预期异步阶段'); },
    advancePreparationTimeout() { now += 15001; },
    expire() { const entry = [...timers.entries()][0]; assert.ok(entry); timers.delete(entry[0]); entry[1].fn(); },
  };
}

test('印刷与预览共享隐藏画布队列，预览尺寸受限且没有印刷回填字段', async () => {
  const pending = deferred();
  const h = setup({ firstCapture: pending });
  const print = h.render().captureOrderPrintImages({ traceSource: 'save' });
  const preview = h.render().capturePreviewTextures({ activeScene: 'background', renderQuality: 'low' });
  await h.until(() => h.calls.length === 1);
  assert.equal(h.calls.length, 1);
  pending.resolve('tmp-print-composite');
  const images = await print;
  const textures = await preview;
  assert.equal(images.printImg1Uri, 'tmp-1-normalized');
  assert.deepEqual(h.calls.map(call => call.layer), ['composite', 'background', 'foreground', 'composite', 'background']);
  assert.equal(h.calls[1].size.height, 1301);
  assert.ok(h.calls.slice(3).every(call => call.size.height * 3 <= 1024));
  assert.ok(!('printImg1Uri' in textures));
  assert.ok(!('renderedPreviewUri' in textures));
  assert.equal(h.calls[3].snapshot, h.calls[4].snapshot);
  assert.ok(textures.backgroundTextureUri);
  assert.equal(textures.foregroundTextureUri, undefined);
  assert.equal(h.render().exportCanvasMounted, false);
});

test('native 超时不释放画布执行权，尾回调后才允许下一任务且释放晚到文件', async () => {
  const pending = deferred();
  const h = setup({ firstCapture: pending });
  const first = h.render().captureOrderPrintImages();
  const failed = assert.rejects(first, /DIY export capture timed out/);
  await h.until(() => h.calls.length === 1 && h.timers.size > 0);
  h.expire();
  await failed;
  const next = h.render().capturePreviewTextures({ activeScene: 'background' });
  await settle(); await settle();
  assert.equal(h.calls.length, 1, 'native 未结束前不能再次 captureRef');
  pending.resolve('late-native-file');
  await next;
  assert.ok(h.released.includes('late-native-file'));
  assert.equal(h.calls.length, 3);
});

test('后台使已排队请求失效，恢复后只有新请求可执行', async () => {
  const h = setup();
  const old = h.render().capturePreviewTextures();
  h.changeState('background');
  h.changeState('active');
  await assert.rejects(old, /DIY export cancelled/);
  assert.equal(h.calls.length, 0);
  await h.render().capturePreviewTextures({ activeScene: 'background' });
  assert.equal(h.calls.length, 2);
});

test('卸载后 native 晚到不生成后续层或可保存结果', async () => {
  const pending = deferred();
  const h = setup({ firstCapture: pending });
  const task = h.render().captureOrderPrintImages();
  const failed = assert.rejects(task, /DIY export cancelled/);
  await h.until(() => h.calls.length === 1);
  h.unmount();
  pending.resolve('late-after-unmount');
  await failed;
  assert.equal(h.calls.length, 1);
  assert.ok(h.released.includes('late-after-unmount'));
});

test('画布资源准备期间取消会卸载，旧 ready 回调不能污染下一挂载', async () => {
  const h = setup({ ready: false });
  const task = h.render().capturePreviewTextures();
  // ready 等待使用 Date.now 的超时；在此以后台取消退出循环，直接验证就绪门禁与清理。
  const failed = assert.rejects(task, /DIY export cancelled/);
  await h.until(() => h.render().exportCanvasMounted);
  const oldId = h.render().exportRenderId;
  h.changeState('background');
  await failed;
  h.changeState('active');
  const latest = h.render();
  latest.onExportRenderReadyChange(oldId, true);
  assert.equal(latest.exportCanvasReadyRef.current, false);
  assert.equal(h.calls.length, 0);
  assert.equal(latest.exportCanvasMounted, false);
});


test('资源就绪等待超时释放挂载且未调用 native capture', async () => {
  const h = setup({ ready: false });
  const task = h.render().capturePreviewTextures();
  const failed = assert.rejects(task, /DIY export canvas preparation timed out/);
  await h.until(() => h.render().exportCanvasMounted);
  // 等准备循环已经进入，避免在计时起点前推进假时钟。
  await settle(); await settle(); await settle(); await settle();
  h.advancePreparationTimeout();
  await failed;
  assert.equal(h.calls.length, 0);
  assert.equal(h.render().exportCanvasMounted, false);
});

test('native 尾任务始终不返回时后续请求超时报错，不并发截图', async () => {
  const h = setup({ firstCapture: deferred() });
  const first = h.render().captureOrderPrintImages();
  const failed = assert.rejects(first, /DIY export capture timed out/);
  await h.until(() => h.calls.length === 1 && h.timers.size > 0);
  h.expire();
  await failed;
  const next = h.render().capturePreviewTextures();
  const blocked = assert.rejects(next, /DIY native capture is still pending/);
  await h.until(() => h.timers.size > 0);
  h.expire();
  await blocked;
  assert.equal(h.calls.length, 1);
});
