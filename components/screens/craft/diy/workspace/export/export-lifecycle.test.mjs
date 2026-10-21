import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deferred, hookHarness, settle } from '../test-utils/hook-harness.mjs';
import { loadDiyModule } from '../test-utils/diy-modules.mjs';

function setup({ firstCapture, ready = true, isDualMode = true, platform = 'ios', exactSize = false, failNormalization = false, failAdoption = false, failAdoptionAt = 0 } = {}) {
  const calls = [], released = [], listeners = new Set(), timers = new Map();
  const work = { lineArtQueries: 0, normalizations: 0, adoptions: 0 };
  const draft = loadDiyModule('@/features/diy/document/queries').createEmptyDraft({ modelName: 'test', craftMode: 'dual' });
  const state = { currentState: 'active', addEventListener: (_, fn) => { listeners.add(fn); return { remove: () => listeners.delete(fn) }; } };
  let h, current, serial = 0, timerId = 0, now = 0;
  const render = () => {
    current = h.render({ getCurrentDraft: () => draft, isDualMode });
    current.exportCanvasRef.current = { view: 'canvas' };
    current.exportTextureAtlasRef.current = { view: 'atlas' };
    if (ready && current.exportCanvasMounted) current.onExportRenderReadyChange(current.exportRenderId, true);
    return current;
  };
  const deps = {
    'react-native': { AppState: state, Platform: { OS: platform }, Image: { getSize: (_, success) => success(exactSize ? 1887 : 1886, 3903) }, PixelRatio: { get: () => 3 } },
    'expo-status-bar': { setStatusBarStyle: () => {} },
    'react-native-view-shot': {
      captureRef: (target, options) => {
        const call = { target, options, snapshot: current.exportDraftSnapshot, assetUris: current.exportAssetUriMap, size: current.exportCanvasSize, layer: current.exportLayerMode };
        calls.push(call);
        if (firstCapture && calls.length === 1) return firstCapture.promise;
        return Promise.resolve('tmp-' + ++serial);
      },
      releaseCapture: uri => released.push(uri),
    },
    'expo-image-manipulator': {
      SaveFormat: { PNG: 'png' },
      manipulateAsync: async (uri, actions) => {
        work.normalizations += 1;
        if (failNormalization) throw new Error('normalization failed');
        return { uri: uri + '-normalized', width: actions[0].resize.width, height: actions[0].resize.height };
      },
    },
    '@/api': { case3dElapsedMs: () => 0, case3dTrace: () => {}, debugLog: () => {} },
    '@/features/diy/document/constants': loadDiyModule('@/features/diy/document/constants'),
    '@/features/diy/export/snapshot': loadDiyModule('@/features/diy/export/snapshot'),
    '@/features/diy/export/png-size': { readDiyPngPixelSize: () => ({ width: exactSize ? 1887 : 1886, height: 3903 }) },
    '@/features/diy/export/temporary-files': {
      adoptDiyTemporaryExportFile: uri => { if (++work.adoptions === failAdoptionAt || failAdoption) throw new Error('adoption failed'); return uri; },
      discardDiyGeneratedExportFile: uri => released.push(uri),
      releaseDiyTemporaryExportFiles: uris => uris.filter(Boolean).forEach(uri => released.push(uri)),
    },
    '@/features/diy/export/files': { isDiyExportFileAvailable: uri => !uri.includes('missing') },
    '@/features/diy/export/preview-plan': loadDiyModule('@/features/diy/export/preview-plan'),
    '@/features/factory-composite/constants': { FACTORY_BLEED_EXPORT_PX: 0 },
    '@/features/factory-composite/line-art-size': { resolveLineArtPixelSize: async () => {
      work.lineArtQueries += 1; return { width: 1887, height: 3903 };
    } },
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
  return { render, calls, released, timers, draft, work, unmount: h.unmount,
    changeState: next => { state.currentState = next; listeners.forEach(fn => fn(next)); },
    async until(predicate) { for (let i = 0; i < 100; i++) { if (predicate()) return; await settle(); } assert.fail('未到达预期异步阶段'); },
    advancePreparationTimeout() { now += 15001; },
    expire() { const entry = [...timers.entries()][0]; assert.ok(entry); timers.delete(entry[0]); entry[1].fn(); },
  };
}

for (const isDualMode of [false, true]) test(`${isDualMode ? '双层' : '单层'}普通保存只生成展示图，不查询线稿、不二次编码、不回填印刷字段`, async () => {
  const h = setup({ isDualMode });
  const result = await h.render().captureDraftPreviewImages();
  assert.deepEqual(h.calls.map(call => call.layer), isDualMode
    ? ['composite', 'background', 'foreground'] : ['composite', 'foreground']);
  assert.ok(h.calls.every(call => Math.max(call.size.width, call.size.height) * 3 <= 1536));
  assert.equal(h.work.lineArtQueries, 0);
  assert.equal(h.work.normalizations, 0);
  assert.equal(result.renderedPreviewUri, 'tmp-1');
  assert.equal(result.previewBackgroundTextureUri, isDualMode ? 'tmp-2' : undefined);
  assert.equal(result.previewForegroundTextureUri, isDualMode ? 'tmp-3' : 'tmp-2');
  assert.ok(result.expectedExportSignature);
  assert.ok(!('printImg1Uri' in result));
  assert.ok(!('printImg2Uri' in result));
});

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

test('保存展示使用预览素材，随后提交印刷仍使用原图', async () => {
  const h = setup();
  h.draft.assets.push({ id: 'asset', uri: 'original.png', previewUri: 'preview.png' });
  await h.render().captureDraftPreviewImages();
  await h.render().captureOrderPrintImages();
  assert.ok(h.calls.slice(0, 3).every(call => call.assetUris.asset === 'preview.png'));
  assert.ok(h.calls.slice(3).every(call => call.assetUris.asset === 'original.png'));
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

for (const platform of ['android', 'ios']) test(platform + ' 精确像素输出跳过二次 PNG 编码，只有 Android 传目标像素参数', async () => {
  const h = setup({ platform, exactSize: true });
  await h.render().captureOrderPrintImagesForSubmit();
  assert.equal(h.work.normalizations, 0);
  for (const call of h.calls.slice(1)) {
    assert.equal(call.options.width, platform === 'android' ? 1887 : undefined);
    assert.equal(call.options.height, platform === 'android' ? 3903 : undefined);
  }
});

test('提交只复用签名匹配且整组文件存在的制作文件；改图或丢文件重新导出', async () => {
  const h = setup({ platform: 'android', exactSize: true });
  const stages = [];
  const first = await h.render().captureOrderPrintImagesForSubmit(stage => stages.push(stage));
  Object.assign(h.draft.exports, first);
  await h.render().captureOrderPrintImagesForSubmit();
  assert.equal(h.calls.length, 3);
  assert.deepEqual(stages, ['check', 'prepare', 'background', 'foreground']);
  h.draft.exports.printImg2Uri = 'missing';
  const repaired = await h.render().captureOrderPrintImagesForSubmit();
  assert.equal(h.calls.length, 6);
  Object.assign(h.draft.exports, repaired);
  h.draft.scenes.foreground.backgroundOpacity = 0.37;
  await h.render().captureOrderPrintImagesForSubmit();
  assert.equal(h.calls.length, 9);
});

for (const failure of ['normalization', 'adoption']) test(failure + ' 失败释放未返回的当层截图和已完成层，后续可重试', async () => {
  const h = setup({ failNormalization: failure === 'normalization', failAdoption: failure === 'adoption' });
  await assert.rejects(h.render().captureOrderPrintImages(), new RegExp(failure + ' failed'));
  assert.ok(h.released.includes('tmp-1'), '第一张截图必须释放');
  if (failure === 'normalization') assert.ok(h.released.includes('tmp-2'), '尚未返回的归一化输入也必须释放');
  assert.equal(h.render().exportCanvasMounted, false);
});

test('归一化成功但新 PNG 接管失败时释放原截图、新 PNG 与前序层', async () => {
  const h = setup({ failAdoptionAt: 3 });
  await assert.rejects(h.render().captureOrderPrintImages(), /adoption failed/);
  assert.ok(h.released.includes('tmp-1'));
  assert.ok(h.released.includes('tmp-2'));
  assert.ok(h.released.includes('tmp-2-normalized'));
});
