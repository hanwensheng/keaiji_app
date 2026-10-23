import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function load(path, dependencies = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code, { module, exports: module.exports, require(name) {
    if (name in dependencies) return dependencies[name];
    throw new Error('未提供依赖：' + name);
  } });
  return module.exports;
}
const rendered = load('./rendered-element.ts');
const fileLease = load('../../features/diy/export/asset-lease.ts');
const queries = load('../../features/diy/document/queries.ts', {
  './constants': load('../../features/diy/document/constants.ts'),
  './text-layout': load('../../features/diy/document/text-layout.ts', {
    './constants': load('../../features/diy/document/constants.ts'),
  }),
});
const image = { id: 'image', type: 'image', assetId: 'a', scene: 'background', visible: true,
  transform: { x: 0, y: 0, width: 100, height: 200, rotation: 0 }, outlineWidth: 0 };
const flush = () => new Promise((resolve) => setImmediate(resolve));

test('资源宿主按可见来源持有变体，变换不重复获取，换源和卸载释放所有权', () => {
  let retained = 0, released = 0;
  const sources = [];
  const h = resourceHarness({ retain(uris) { sources.push(uris); retained++; return () => { released++; }; } });
  h.render();
  h.render({ backgroundElements: [image], assetUriMap: { a: 'original', unused: 'unused' } });
  h.render({ backgroundElements: [{ ...image, transform: { ...image.transform, x: 20 } }], assetUriMap: { a: 'original' } });
  assert.equal(retained, 2);
  assert.equal(released, 1);
  assert.deepEqual(Array.from(sources.at(-1)), ['original']);
  h.render({ backgroundElements: [{ ...image, visible: false }], assetUriMap: { a: 'original' } });
  assert.deepEqual(Array.from(sources.at(-1)), []);
  h.unmount();
  assert.equal(retained, released);
});

test('资源租约包含同源副本的实际翻转版本，手势预览切换版本且隐藏导出不限制事务', () => {
  const owners = [];
  const h = resourceHarness({ retain(uris, keys) {
    owners.push({ uris, keys }); return () => {};
  } });
  const x = { ...image, transform: { ...image.transform, flipX: true } };
  const y = { ...image, id: 'copy', transform: { ...image.transform, flipY: true } };
  h.render({ backgroundElements: [x, y], assetUriMap: { a: 'original' } });
  assert.deepEqual(Array.from(owners.at(-1).keys), ['flip:original:false:true', 'flip:original:true:false']);
  h.render({ backgroundElements: [x], assetUriMap: { a: 'original' },
    activeTransformOverride: { elementId: x.id, transform: { ...x.transform, flipX: false } } });
  assert.deepEqual(Array.from(owners.at(-1).keys), []);
  h.render({ backgroundElements: [x], assetUriMap: { a: 'original' }, transparentBackground: true });
  assert.equal(owners.at(-1).uris, undefined);
  h.unmount();
});

test('几何命中按旋转矩形和视觉顶层返回元素，空白返回 undefined', () => {
  const rotated = { ...image, id: 'rotated', transform: { x: 50, y: 50, width: 100, height: 40, rotation: 90 } };
  const top = { ...image, id: 'top', transform: { x: 70, y: 60, width: 50, height: 50, rotation: 0 } };
  assert.equal(queries.hitTestDiyCanvasElement([rotated, top], { x: 80, y: 80 })?.id, 'top');
  assert.equal(queries.hitTestDiyCanvasElement([rotated], { x: 100, y: 90 })?.id, 'rotated');
  assert.equal(queries.hitTestDiyCanvasElement([rotated], { x: 0, y: 0 }), undefined);
  assert.equal(queries.hitTestDiyCanvasElement([{ ...rotated, visible: false }], { x: 100, y: 90 }), undefined);
  assert.equal(queries.hitTestDiyCanvasElement([rotated], { x: Infinity, y: 90 }), undefined);
  assert.equal(queries.hitTestDiyCanvasElement([{ ...image, transform: { ...image.transform, width: 0 } }], { x: 0, y: 0 }), undefined);
});
function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

// 执行真实 Hook 的状态、依赖与 cleanup；异步边界用可控 Promise，不复制资源规则。
function resourceHarness({ cache = async (uri) => uri, clip = async () => undefined, flip = async (uri) => uri, preview = async (uri) => uri, retain = () => () => {} } = {}) {
  const resolvedFlips = new Map();
  const frames = [];
  const slots = [];
  let cursor = 0, dirty = false, writes = 0, effects = [], lastOptions;
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!slots[index]) slots[index] = { value: initial };
      return [slots[index].value, (update) => {
        const next = typeof update === 'function' ? update(slots[index].value) : update;
        if (!Object.is(next, slots[index].value)) { slots[index].value = next; dirty = true; writes++; }
      }];
    },
    useMemo(callback, deps) {
      const index = cursor++;
      if (!slots[index] || !deps.every((value, i) => Object.is(value, slots[index].deps[i]))) {
        slots[index] = { value: callback(), deps };
      }
      return slots[index].value;
    },
    useEffect(callback, deps) {
      const index = cursor++;
      if (!slots[index] || !deps.every((value, i) => Object.is(value, slots[index].deps[i]))) {
        const previous = slots[index];
        slots[index] = { deps };
        effects.push(() => { previous?.cleanup?.(); slots[index].cleanup = callback(); });
      }
    },
  };
  const { useCanvasResources: renderResources } = load('./use-canvas-resources.ts', {
    react,
    '@/features/diy/export/asset-lease': fileLease, 'react-native': { Platform: { OS: 'ios' } }, '@/api': { debugLog() {} },
    '@/features/app-cache/model-cache': { resolveCachedDeviceAssetUri: cache },
    '@/features/diy/image/canvas-variant-cache': { retainDiyCanvasVariants: retain },
    '@/features/diy/image/canvas-preview-cache': { resolveDiyCanvasPreviewUri: preview },
    '@/features/diy/image/flipped-image-cache': {
      getDiyFlippedImageVariantKey: (uri, x, y) => `${uri}:${x}:${y}`,
      getResolvedDiyFlippedImageUri: (uri, x, y) => resolvedFlips.get(`${uri}:${x}:${y}`),
      resolveDiyFlippedImageUri: async (uri, x, y) => {
        const key = `${uri}:${x}:${y}`;
        if (resolvedFlips.has(key)) return resolvedFlips.get(key);
        const result = await flip(uri, x, y); resolvedFlips.set(key, result); return result;
      },
    },
    '@/features/diy/image/line-art-inner-clip': {
      toLineArtPreviewUri: (uri) => uri + '-preview', resolveDiyLineArtInnerClip: clip,
    },
    './rendered-element': rendered, '@/assets/images/default-phone.png': 1,
  });
  const defaults = { backgroundElements: [], foregroundElements: [], assetUriMap: {}, showCaseOverlay: true, transparentBackground: false };
  return {
    render(options = lastOptions) {
      lastOptions = options;
      let output, rounds = 0;
      do {
        dirty = false; cursor = 0;
        output = renderResources({ ...defaults, ...options });
        frames.push(output);
        const pending = effects; effects = []; pending.forEach((effect) => effect());
        assert.ok(++rounds < 20, 'Hook 不得无限触发状态更新');
      } while (dirty);
      return output;
    },
    unmount() { slots.forEach((slot) => slot.cleanup?.()); },
    get writes() { return writes; },
    frames,
  };
}

test('X→Y→原图→X 首个 render 直接显示缓存翻转，不等待 effect 回写或重新生成', async () => {
  let conversions = 0;
  const h = resourceHarness({ flip: async (uri, x, y) => { conversions++; return uri + ':' + x + ':' + y; } });
  const original = { backgroundElements: [image], assetUriMap: { a: 'original' } };
  const x = { ...original, backgroundElements: [{ ...image, transform: { ...image.transform, flipX: true } }] };
  const y = { ...original, backgroundElements: [{ ...image, transform: { ...image.transform, flipY: true } }] };
  h.render(x); await flush(); h.render(x);
  h.render(y); await flush(); h.render(y);
  h.render(original); await flush(); h.render(original);
  const firstFrame = h.frames.length;
  h.render(x);
  assert.equal(h.frames[firstFrame].flippedAssetUriMap['original:true:false'], 'original:true:false');
  await flush(); h.render(x);
  assert.equal(conversions, 2, '只生成用户实际用过的 X/Y，不预生成 XY，也不重复生成 X');
  h.unmount();
});

test('显示副本合并手势与描边，不改变原元素且不影响其他目标', () => {
  const original = structuredClone(image);
  const transform = { ...image.transform, x: 80, rotation: 30, flipX: true };
  const preview = { activeTransformOverride: { elementId: image.id, transform },
    outlinePreview: { elementId: image.id, outlineColor: '#123456', outlineWidth: 4 } };
  const result = rendered.getDiyRenderedElement(image, preview);
  assert.equal(result.transform, transform);
  assert.equal(result.outlineWidth, 4);
  assert.equal(result.outlineColor, '#123456');
  assert.deepEqual(image, original);
  const other = { ...image, id: 'other' };
  assert.equal(rendered.getDiyRenderedElement(other, preview), other);
  assert.equal(rendered.getDiyRenderedElement(image, {}), image, '取消预览恢复草稿引用');
});

test('草稿加载即预热双场景可见素材；跳过隐藏/废弃素材，实际翻转完成后才预热变体', async () => {
  const warmed = [];
  const flipped = deferred();
  const h = resourceHarness({ preview: async uri => { warmed.push(uri); return uri; }, flip: () => flipped.promise });
  const options = { backgroundElements: [image, { ...image, assetId: 'hidden', visible: false }],
    foregroundElements: [{ ...image, id: 'front', assetId: 'b', scene: 'foreground', transform: { ...image.transform, flipX: true } }],
    assetUriMap: { a: 'original', b: 'front', hidden: 'hidden', retired: 'retired' } };
  h.render(options);
  assert.deepEqual(warmed, ['original']);
  flipped.resolve('flipped'); await flush(); h.render();
  assert.ok(warmed.includes('flipped'));
  for (const uri of ['front', 'hidden', 'retired']) assert.ok(!warmed.includes(uri));
  const count = warmed.length;
  h.render({ ...options, activeTransformOverride: { elementId: image.id, transform: { ...image.transform, x: 80 } } });
  assert.equal(warmed.length, count, '移动不重新预热相同 URI');
  let exportPreviews = 0;
  const exporting = resourceHarness({ preview: async () => { exportPreviews++; return 'preview'; } });
  exporting.render({ ...options, transparentBackground: true });
  assert.equal(exportPreviews, 0, '高清导出不得生成预览');
  h.unmount(); exporting.unmount();
});

test('文字颜色、字体与变换同时预览；图片忽略文字预览', () => {
  const text = { ...image, type: 'text', color: '#000000', fontFamily: 'old', fontWeight: '400', fontPresetKey: 'old' };
  const original = structuredClone(text);
  const preview = { activeTransformOverride: { elementId: text.id, transform: { ...text.transform, x: 90 } },
    textColorPreview: { elementId: text.id, color: '#ffffff' },
    textStylePreview: { elementId: text.id, fontPresetKey: 'custom', fontWeight: '700' } };
  const result = rendered.getDiyRenderedElement(text, preview);
  assert.equal(result.color, '#ffffff');
  assert.equal(result.fontFamily, undefined, '换预设清除旧自定义字体');
  assert.equal(result.fontWeight, '700');
  assert.equal(result.transform.x, 90);
  assert.deepEqual(text, original);
  assert.equal(rendered.getDiyRenderedElement(image, { textColorPreview: preview.textColorPreview }), image);
});

test('混合命中保持绘制顺序、锁定可选、隐藏及非活动场景排除', () => {
  const locked = { ...image, id: 'locked', locked: true };
  const text = { ...image, id: 'text', type: 'text' };
  const foreground = { ...image, id: 'foreground', scene: 'foreground' };
  const options = { backgroundElements: [image, locked, { ...image, id: 'hidden', visible: false }, text],
    foregroundElements: [foreground], interactiveSceneKey: 'background', showBackgroundLayer: true, showForegroundLayer: true };
  const ids = (value) => Array.from(value, (element) => element.id);
  assert.deepEqual(ids(queries.getDiyCanvasHitElements(options)), ['image', 'locked', 'text']);
  assert.deepEqual(ids(queries.getDiyCanvasHitElements({ ...options, showBackgroundLayer: false })), []);
  assert.deepEqual(ids(queries.getDiyCanvasHitElements({ ...options, interactiveSceneKey: 'foreground' })), ['foreground']);
  assert.deepEqual(ids(queries.getDiyCanvasHitElements({ ...options, interactiveSceneKey: undefined })), []);
});

test('资源缓存完成后仅解析最终线稿；拖动不重新缓存模板且就绪等待裁剪', async () => {
  const pendingCache = [], parseCalls = [], parsed = deferred(), ready = [];
  const harness = resourceHarness({ cache(uri) { const task = deferred(); pendingCache.push({ uri, ...task }); return task.promise; },
    clip(uri) { parseCalls.push(uri); return parsed.promise; } });
  const options = { caseLineImageUri: 'line', caseBackImageUri: 'back', caseRingImageUri: 'ring',
    backgroundElements: [image], onRenderReadyChange: (value) => ready.push(value) };
  harness.render(options);
  assert.equal(ready.at(-1), false);
  assert.equal(parseCalls.length, 0);
  pendingCache.forEach((item) => item.resolve(item.uri ? 'cached-' + item.uri : undefined));
  await flush();
  let output = harness.render();
  assert.deepEqual(parseCalls, ['cached-line-preview']);
  assert.equal(output.caseBackSource.uri, 'back', '轮廓完成前不能先发布缓存模板');
  assert.equal(output.isCaseTemplateReady, false);
  assert.equal(output.isLineArtClipReady, false);
  const clip = { x: 2, y: 3, width: 220, height: 460, radius: 12 };
  parsed.resolve(clip); await flush(); output = harness.render();
  assert.equal(output.isCaseTemplateReady, true);
  assert.equal(output.caseBackSource.uri, 'cached-back');
  assert.equal(output.caseRingSource.uri, 'cached-ring');
  assert.equal(output.lineArtInnerClip, clip);
  assert.equal(ready.at(-1), true);
  harness.render({ ...options, activeTransformOverride: { elementId: image.id, transform: { ...image.transform, x: 300 } } });
  assert.equal(pendingCache.length, 5);
  assert.equal(parseCalls.length, 1);
});

test('切换模板忽略旧缓存和旧裁剪结果，卸载后不写回', async () => {
  const pendingCache = [], pendingClip = [];
  const harness = resourceHarness({ cache(uri) { const task = deferred(); pendingCache.push({ uri, ...task }); return task.promise; },
    clip(uri) { const task = deferred(); pendingClip.push({ uri, ...task }); return task.promise; } });
  harness.render({ caseLineImageUri: 'a' });
  harness.render({ caseLineImageUri: 'b' });
  pendingCache.slice(0, 5).forEach((item) => item.resolve(item.uri)); await flush();
  assert.equal(pendingClip.length, 0, '旧模板缓存完成不发起裁剪');
  pendingCache.slice(5, 10).forEach((item) => item.resolve(item.uri)); await flush();
  assert.equal(pendingClip[0].uri, 'b-preview');
  harness.render({ caseLineImageUri: 'c' });
  const beforeOldClip = harness.writes;
  pendingClip[0].resolve({ radius: 99 }); await flush();
  assert.equal(harness.writes, beforeOldClip);
  pendingCache.slice(10).forEach((item) => item.resolve(item.uri)); await flush();
  assert.equal(pendingClip[1].uri, 'c-preview');
  harness.unmount();
  const beforeUnmountedClip = harness.writes;
  pendingClip[1].resolve({ radius: 20 }); await flush();
  assert.equal(harness.writes, beforeUnmountedClip);
});

test('线稿缓存完成便开始轮廓解析，不被慢背板资源阻塞', async () => {
  const back = deferred(), calls = [];
  const h = resourceHarness({ cache: uri => uri === 'back' ? back.promise : Promise.resolve(uri),
    clip: async uri => { calls.push(uri); return { silhouettePath: 'path' }; } });
  h.render({ caseBackImageUri: 'back', caseLineImageUri: 'line' });
  await flush();
  assert.deepEqual(calls, ['line-preview']);
  assert.equal(h.render().isCaseTemplateReady, false);
  back.resolve('cached-back'); await flush();
  assert.equal(h.render().isCaseTemplateReady, true);
});

test('模板切换首帧不复用旧线稿及轮廓，延迟解析完成后整组发布；移除线稿也不残留', async () => {
  const pending = [];
  const h = resourceHarness({ cache: async uri => uri ? 'cached-' + uri : undefined,
    clip: uri => { const task = deferred(); pending.push({ uri, ...task }); return task.promise; } });
  h.render({ caseLineImageUri: 'a', caseBackImageUri: 'back-a' });
  await flush();
  const aClip = { x: 0, y: 0, width: 220, height: 460, radius: 30, silhouettePath: 'a-path' };
  pending[0].resolve(aClip); await flush();
  assert.equal(h.render().lineArtInnerClip, aClip);
  const frame = h.frames.length;
  let out = h.render({ caseLineImageUri: 'b', caseBackImageUri: 'back-b' });
  assert.equal(h.frames[frame].isCaseTemplateReady, false, 'effect 运行前已关闭展示');
  assert.equal(out.lineArtInnerClip, undefined);
  assert.equal(out.caseDisplaySource.uri, 'b-preview');
  assert.equal(out.caseBackSource.uri, 'back-b');
  await flush(); out = h.render();
  assert.equal(out.isCaseTemplateReady, false, '缓存完成但轮廓解析未完成');
  assert.equal(out.lineArtInnerClip, undefined);
  assert.equal(out.caseDisplaySource.uri, 'b-preview');
  const bClip = { ...aClip, silhouettePath: 'b-path' };
  pending[1].resolve(bClip); await flush(); out = h.render();
  assert.equal(out.isCaseTemplateReady, true);
  assert.equal(out.caseDisplaySource.uri, 'cached-b-preview');
  assert.equal(out.caseBackSource.uri, 'cached-back-b');
  assert.equal(out.lineArtInnerClip, bClip);
  out = h.render({ caseBackImageUri: 'back-c' });
  assert.equal(out.caseDisplaySource.uri, 'back-c');
  assert.equal(out.caseOverlaySource, undefined);
  assert.equal(out.lineArtInnerClip, undefined);
  assert.equal(out.isCaseTemplateReady, false);
});

test('实际翻转就绪前阻断截图；拖动不重启变体，完成后恢复就绪', async () => {
  const pending = deferred(), calls = [], ready = [];
  const harness = resourceHarness({ flip(uri, x, y) { calls.push({ uri, x, y }); return pending.promise; } });
  const options = { backgroundElements: [{ ...image, transform: { ...image.transform, flipX: true } }],
    assetUriMap: { a: 'original' }, onRenderReadyChange: (value) => ready.push(value) };
  harness.render(options); await flush(); harness.render();
  assert.equal(ready.at(-1), false);
  harness.render({ ...options, activeTransformOverride: { elementId: image.id, transform: { ...options.backgroundElements[0].transform, x: 50 } } });
  assert.equal(calls.length, 1);
  pending.resolve('flipped'); await flush();
  const output = harness.render();
  assert.equal(ready.at(-1), true);
  assert.equal(output.flippedAssetUriMap['original:true:false'], 'flipped');
});

test('隐藏导出不生成低清翻转变体，模板仍按原接线就绪', async () => {
  let calls = 0;
  const ready = [];
  const harness = resourceHarness({ flip() { calls++; return Promise.resolve('preview'); } });
  harness.render({ transparentBackground: true, backgroundElements: [{ ...image, transform: { ...image.transform, flipX: true } }],
    assetUriMap: { a: 'original' }, caseMaskImageUri: 'mask', onRenderReadyChange: (value) => ready.push(value) });
  await flush();
  const output = harness.render();
  assert.equal(calls, 0);
  assert.equal(output.caseOverlaySource.uri, 'mask');
  assert.equal(ready.at(-1), true);
});


test('抠图/素材更新不改变未变模板 source 引用，避免反复刷新蒙版', async () => {
  const h = resourceHarness();
  const options = { caseBaseImageUri: 'base', caseLineImageUri: 'line', caseRingImageUri: 'ring' };
  h.render(options);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const before = h.render(options);
  const after = h.render({ ...options, foregroundElements: [{ ...image, type: 'cutout' }], assetUriMap: { test: 'cutout-uri' } });
  for (const key of ['caseBackSource', 'caseDisplaySource', 'caseOverlaySource', 'caseRingSource']) {
    assert.equal(after[key], before[key], key);
  }
  h.unmount();
});


test('画布按实际图层保护原文件，隐藏截图也持有，换源和卸载释放', () => {
  const h = resourceHarness();
  const uri = 'file:///raw-lease-original.png', next = 'file:///raw-lease-next.png';
  h.render({ backgroundElements: [image], assetUriMap: { a: uri, unused: 'unused-file' } });
  assert.equal(fileLease.isDiyAssetLeased(uri), true);
  assert.equal(fileLease.isDiyAssetLeased('unused-file'), false);
  h.render({ backgroundElements: [image], assetUriMap: { a: uri }, transparentBackground: true });
  assert.equal(fileLease.isDiyAssetLeased(uri), true);
  h.render({ backgroundElements: [image], assetUriMap: { a: next } });
  assert.equal(fileLease.isDiyAssetLeased(uri), false);
  assert.equal(fileLease.isDiyAssetLeased(next), true);
  h.unmount(); assert.equal(fileLease.isDiyAssetLeased(next), false);
});
