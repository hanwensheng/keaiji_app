import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function load(path, dependencies = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  runInNewContext(code, { module, exports: module.exports, require(name) {
    if (name in dependencies) return dependencies[name];
    throw new Error('未提供依赖：' + name);
  } });
  return module.exports;
}
const rendered = load('./rendered-element.ts');
const nodeKeys = load('./use-canvas-node-readiness.ts', { react: {} });
const constants = load('../../features/diy/document/constants.ts');
const queries = load('../../features/diy/document/queries.ts', { './constants': constants, './text-layout': load('../../features/diy/document/text-layout.ts', { './constants': constants }) });
const jsx = (type, props, key) => ({ type, props, key });
const runtime = { jsx, jsxs: jsx, Fragment: 'Fragment' };

// 执行真实宿主，手动推进资源/SVG 完成；验证加载反馈与截图门禁的组合，非原生像素验收。
function canvasHarness() {
  const slots = [];
  let cursor = 0, dirty = false, effects = [], resourceOptions, templateReady = true;
  const react = {
    memo: component => component, forwardRef: component => component,
    useRef: value => react.useMemo(() => ({ current: value }), []),
    useMemo(callback, deps) {
      const index = cursor++;
      if (!slots[index] || deps.some((value, i) => !Object.is(value, slots[index].deps[i]))) slots[index] = { value: callback(), deps };
      return slots[index].value;
    },
    useCallback: (callback, deps) => react.useMemo(() => callback, deps),
    useState(initial) {
      const index = cursor++;
      if (!slots[index]) {
        const slot = { value: initial };
        slot.set = value => { const next = typeof value === 'function' ? value(slot.value) : value; if (!Object.is(slot.value, next)) { slot.value = next; dirty = true; } };
        slots[index] = slot;
      }
      return [slots[index].value, slots[index].set];
    },
    useEffect(callback, deps) {
      const index = cursor++;
      if (!slots[index] || deps.some((value, i) => !Object.is(value, slots[index].deps[i]))) {
        slots[index] = { deps }; effects.push(callback);
      }
    },
  };
  const readiness = load('./use-canvas-node-readiness.ts', { react });
  const { DiyEditorCanvas } = load('./canvas.tsx', {
    './canvas-ready-image': { CanvasReadyImage: 'Image' },
    './use-canvas-node-readiness': readiness,
    './use-canvas-committed-ready': { useCanvasCommittedReady: ready => ready },
    react, 'react/jsx-runtime': runtime,
    'react-native': { Platform: { OS: 'ios' }, Image: 'Image', Pressable: 'Pressable', View: 'View', Text: 'Text', ActivityIndicator: 'Spinner' },
    '@/api': { debugLog() {} },
    './use-canvas-resources': { useCanvasResources: options => { resourceOptions = options; return { isCaseTemplateReady: templateReady, caseDisplaySource: { uri: 'base' }, caseOverlaySource: { uri: 'overlay' } }; } },
    './rendered-element': rendered,
    './canvas-interaction-layer': { DiyCanvasInteractionLayer: 'Interaction' },
    '@/features/diy/document/constants': { DIY_CANVAS_WIDTH: 220, DIY_CANVAS_HEIGHT: 460 },
    '@/hooks/use-design-scale': { useDesignScale: () => ({ scaleSize: value => value }) },
    './canvas-native-layers': { DiyCanvasNativeLayers: 'Native', DiyCanvasNativeOverflow: 'Overflow' },
    './canvas-svg-layers': { DiyCanvasSvgLayers: 'Svg' },
  });
  return {
    templateReady: ready => { templateReady = ready; },
    resourcesReady: ready => resourceOptions.onRenderReadyChange(ready),
    completeTemplates(tree) { nodes(tree, 'Image').forEach(node => { const instance = {}; node.props.onNodeState(node.props.nodeKey, instance, false); node.props.onNodeState(node.props.nodeKey, instance, true); }); },
    render(options = {}) {
      let tree, rounds = 0;
      do {
        dirty = false; cursor = 0; effects = [];
        tree = DiyEditorCanvas({ backgroundScene: { elements: [] }, foregroundScene: { elements: [] }, assetUriMap: {}, ...options });
        effects.forEach(run => run());
        assert.ok(++rounds < 10);
      } while (dirty);
      return tree;
    },
  };
}

test('首次加载立即显示正确模板，仅设计图等待轮廓；切换不露出旧蒙版，透明导出不受影响', () => {
  const h = canvasHarness();
  h.templateReady(false);
  let tree = h.render({ caseLineImageUri: 'line' });
  assert.equal(tree.props.style.opacity, undefined, '不能隐藏整张画布');
  assert.equal(nodes(tree, 'Image').length, 2, '模板和顶部线稿立即挂载展示');
  assert.equal(nodes(tree, 'View').find(node => nodes(node, 'Svg').length && node !== tree && node.props.style.opacity === 0)?.props.style.opacity, 0);
  assert.equal(tree.props.pointerEvents, 'none');
  assert.equal(nodes(tree, 'Interaction').length, 0, '不显示悬空选中框');
  assert.ok(nodes(tree, 'Svg').length, '隐藏期间仍准备原生图层，避免等待加载死锁');
  h.templateReady(true); tree = h.render({ caseLineImageUri: 'line' });
  assert.equal(nodes(tree, 'View').find(node => node.props.style.opacity === 1)?.props.style.opacity, 1);
  assert.equal(tree.props.pointerEvents, 'box-none');
  h.templateReady(false); tree = h.render({ caseLineImageUri: 'next-line' });
  assert.equal(tree.props.style.opacity, undefined);
  assert.ok(nodes(tree, 'View').some(node => node.props.style.opacity === 0));
  tree = h.render({ transparentBackground: true, showCaseOverlay: false });
  assert.equal(tree.props.style.opacity, undefined);
  assert.equal(nodes(tree, 'View').some(node => node.props.style.opacity === 0), false);
});

test('画布准备不显示加载遮罩；截图仍等待资源与 SVG 及后续新素材', () => {
  const h = canvasHarness(), ready = [];
  const options = { onRenderReadyChange: value => ready.push(value) };
  let tree = h.render(options);
  assert.equal(nodes(tree, 'Spinner').length, 0);
  assert.equal(nodes(tree, 'View').some(node => node.props.accessibilityRole === 'progressbar'), false);
  assert.equal(ready.at(-1), false);
  h.resourcesReady(true); tree = h.render(options);
  assert.equal(nodes(tree, 'Spinner').length, 0, '模板就绪但 SVG 未齐备时也不显示遮罩');
  assert.equal(ready.at(-1), false);
  nodes(tree, 'Svg')[0].props.onPreviewReadyChange(true); tree = h.render(options);
  assert.equal(ready.at(-1), false, 'SVG 完成仍须等底图与镜头图加载');
  h.completeTemplates(tree); tree = h.render(options);
  assert.equal(nodes(tree, 'Spinner').length, 0);
  assert.equal(ready.at(-1), true);
  nodes(tree, 'Svg')[0].props.onPreviewReadyChange(false); tree = h.render(options);
  assert.equal(nodes(tree, 'Spinner').length, 0, '后续素材准备保留已显示画布');
  assert.equal(ready.at(-1), false, '不能截取尚缺新素材的画布');
});

test('隐藏导出不包含加载提示；透明分支等待资源与异步描边', () => {
  for (const transparentBackground of [false, true]) {
    const h = canvasHarness(), ready = [];
    const options = { renderWidth: 2200, renderHeight: 4600, transparentBackground, onRenderReadyChange: value => ready.push(value) };
    let tree = h.render(options);
    assert.equal(nodes(tree, 'Spinner').length, 0);
    assert.equal(ready.at(-1), false);
    h.resourcesReady(true); tree = h.render(options);
    assert.equal(ready.at(-1), false);
    if (transparentBackground) {
      nodes(tree, 'Native')[0].props.onRenderReadyChange(true); h.render(options);
      assert.equal(ready.at(-1), true);
      nodes(tree, 'Native')[0].props.onRenderReadyChange(false); h.render(options);
      assert.equal(ready.at(-1), false, '新描边未完成时阻止截图');
    }
    if (!transparentBackground) {
      nodes(tree, 'Svg')[0].props.onPreviewReadyChange(true); h.completeTemplates(tree); h.render(options);
      assert.equal(ready.at(-1), true);
    }
  }
});
function nodes(tree, type) {
  const result = [];
  function visit(node) {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    if (node.type === type) result.push(node);
    visit(node.props?.children);
  }
  visit(tree);
  return result;
}

test('透明 SVG 验收分支保留原图、独立比例及出血；默认 RN 可回退', () => {
  const options = { transparentBackground: true, renderWidth: 2300, renderHeight: 4740,
    renderContentWidth: 2200, renderContentHeight: 4140,
    renderContentOffsetX: 50, renderContentOffsetY: 300,
    canvasOffsetX: 17, canvasOffsetY: 19, assetUriMap: { a: 'original' } };
  assert.equal(nodes(canvasHarness().render(options), 'Native').length, 1);
  const h = canvasHarness(), ready = [];
  const props = { ...options, transparentExportRenderer: 'svg', onRenderReadyChange: value => ready.push(value) };
  let tree = h.render(props);
  assert.equal(nodes(tree, 'Native').length, 0);
  assert.equal(nodes(tree, 'Image').length, 0, '不挂手机壳模板');
  assert.equal(nodes(tree, 'Pressable').length, 0, '透明导出不挂微透明空白命中底色');
  const svg = nodes(tree, 'Svg')[0].props;
  assert.equal(svg.assetUriMap, options.assetUriMap);
  assert.equal(svg.usePreviewAssets, false);
  assert.equal(svg.maskSource, undefined); assert.equal(svg.innerClip, undefined);
  assert.equal(svg.renderScale, 10); assert.equal(svg.renderScaleY, 9);
  assert.equal(svg.canvasOffsetX, 50); assert.equal(svg.canvasOffsetY, 300);
  h.resourcesReady(true); tree = h.render(props);
  assert.equal(ready.at(-1), false);
  nodes(tree, 'Svg')[0].props.onPreviewReadyChange(true); h.render(props);
  assert.equal(ready.at(-1), true);
});
const a = { id: 'a', assetId: 'a', name: 'A', type: 'image', visible: true, scene: 'background',
  transform: { x: 10, y: 20, width: 100, height: 200, rotation: 30 } };
const b = { ...a, id: 'b', assetId: 'b', name: 'B', scene: 'foreground' };

test('RN 图片导出先适配逻辑比例；矩形描边内缘与 SVG 图片边界一致', () => {
  const { DiyCanvasElement } = load('./canvas-native-element.tsx', {
    'react-native-svg': { __esModule: true, default: 'Svg' },
    './canvas-svg-element': { DiyCanvasSvgElement: 'SvgElement' },
    './canvas-ready-image': { CanvasReadyImage: 'Image' },
    './use-canvas-node-readiness': nodeKeys,
    react: { memo: (component) => component }, 'react/jsx-runtime': runtime,
    'react-native': { Image: 'Image', Pressable: 'Pressable', Text: 'Text', View: 'View' },
    '@/features/diy/font/variation': {},
    '@/components/diy-canvas/cutout-outline': { DiyCutoutOutline: 'CutoutOutline' },
    '@/components/diy-canvas/variable-font-text': {},
  });
  for (const type of ['image', 'cutout']) {
    const onOutlineReady = () => {};
    const tree = DiyCanvasElement({ element: { ...a, type, outlineWidth: 4, outlineColor: '#7DCF72',
      contentMode: 'contain', transform: { ...a.transform, flipY: true } },
    assetUri: 'original', renderScale: 2, renderScaleY: 3, layerOpacity: 1, onOutlineReady });
    const content = nodes(tree, 'View')[0];
    assert.equal(content.props.style.height, 400);
    assert.equal(content.props.style.transform[1].scaleY, -1.5);
    assert.equal(content.props.style.overflow, undefined, '图片与 alpha 描边不被内容节点裁剪');
    if (type === 'image') {
      const border = nodes(tree, 'View')[1];
      assert.equal(border.props.style.inset + border.props.style.borderWidth, 0, '内缘位于图片边界，不让图片遮掉半条描边');
      assert.equal(border.props.style.overflow, 'hidden', 'iOS 实线边框仅裁剪自身');
      assert.equal(nodes(border, 'Image').length, 0);
    } else {
      const outline = nodes(tree, 'CutoutOutline')[0];
      assert.equal(outline.props.height, content.props.style.height);
      assert.equal(outline.props.outlineWidth, 8);
      assert.equal(outline.props.onReady, onOutlineReady);
    }
    assert.equal(nodes(tree, 'Image')[0].props.resizeMode, 'contain');
  }
});
const native = load('./canvas-native-layers.tsx', {
  './canvas-ready-image': { CanvasReadyImage: 'Image' },
  react: { memo: (component) => component, useCallback: (callback) => callback }, 'react/jsx-runtime': runtime,
  'react-native': { Image: 'Image', View: 'View' },
  './canvas-native-element': { DiyCanvasElement: 'Element' }, './rendered-element': rendered,
  './use-native-cutout-readiness': { useNativeCutoutReadiness: () => () => {}, getNativeRingNodeKey: () => 'ring' },
});
const nativeOptions = { backgroundElements: [a], foregroundElements: [b], assetUriMap: { a: 'original-a', b: 'original-b' },
  canvasWidth: 2300, canvasHeight: 4740, renderScale: 10, renderScaleY: 9,
  renderContentOffsetX: 80, renderContentOffsetY: 90, stableScaleCanvasValue: (value) => value * 2,
  backgroundLayerOpacity: 0.4, showBackgroundLayer: true, showForegroundLayer: true,
  showRingLayer: true, ringAboveForeground: false, caseRingSource: { uri: 'ring' },
  ignoreElementOpacity: false, onPressElement() {} };

test('RN 绘制保留原图、出血偏移和独立比例；磁环排序正确', () => {
  const tree = native.DiyCanvasNativeLayers(nativeOptions);
  const elements = nodes(tree, 'Element');
  assert.deepEqual(elements.map((node) => node.props.assetUri), ['original-a', 'original-b']);
  assert.deepEqual(elements.map((node) => node.key), ['background:a', 'foreground:b']);
  for (const node of elements) {
    assert.equal(node.props.offsetX, 80); assert.equal(node.props.offsetY, 90);
    assert.equal(node.props.renderScale, 10); assert.equal(node.props.renderScaleY, 9);
    assert.equal(node.props.ignoreOpacity, true);
  }
  assert.equal(elements[0].props.layerOpacity, 1);
  const background = nodes(tree, 'View').find(node => node.props.style?.opacity === 0.4);
  assert.ok(background); assert.equal(background.props.needsOffscreenAlphaCompositing, true);
  assert.equal(elements[1].props.layerOpacity, 1);
  const order = (value) => {
    const result = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node || typeof node !== 'object') return;
      if (node.type === 'Element') result.push(node.props.element.id);
      if (node.type === 'Image') result.push('ring');
      visit(node.props?.children);
    }
    visit(value); return result;
  };
  assert.deepEqual(order(tree), ['a', 'ring', 'b']);
  assert.deepEqual(order(native.DiyCanvasNativeLayers({ ...nativeOptions, ringAboveForeground: true })), ['a', 'b', 'ring']);
  const ringHost = nodes(tree, 'View').find((node) => nodes(node, 'Image').length);
  assert.equal(ringHost.props.pointerEvents, 'none');
});

test('RN 字体预览禁止测量回写，恢复草稿字体后测量回调恢复', () => {
  const text = { ...a, type: 'text', text: '测试', fontWeight: '400' };
  const measure = () => {};
  const options = { ...nativeOptions, backgroundElements: [text], showForegroundLayer: false,
    onTextContentWidthChange: measure, textStylePreview: { elementId: a.id, fontPresetKey: 'custom', fontWeight: '700' } };
  const preview = nodes(native.DiyCanvasNativeLayers(options), 'Element')[0];
  assert.equal(preview.props.element.fontWeight, '700');
  assert.equal(preview.props.onTextContentWidthChange, undefined);
  const restored = nodes(native.DiyCanvasNativeLayers({ ...options, textStylePreview: undefined }), 'Element')[0];
  assert.equal(restored.props.onTextContentWidthChange, measure);
  assert.equal(restored.props.element, text);
});

test('RN 越界副本仅显示 30%，使用视口偏移且不接收触摸', () => {
  const tree = native.DiyCanvasNativeOverflow({ ...nativeOptions, element: a, canvasOffsetX: 3, canvasOffsetY: 4,
    outlinePreview: { elementId: a.id, outlineColor: '#123456', outlineWidth: 2 } });
  assert.equal(tree.props.layerOpacity, 0.3);
  assert.equal(tree.props.offsetX, 3); assert.equal(tree.props.offsetY, 4);
  assert.equal(tree.props.assetUri, 'original-a');
  assert.equal(tree.props.element.outlineWidth, 2);
  assert.equal(tree.props.disablePress, true);
  assert.equal(tree.props.isInteractive, false);
  assert.equal(tree.props.ignoreOpacity, true);
});

function interactionHarness(platform = 'android') {
  const refs = [];
  let cursor = 0;
  const { DiyCanvasInteractionLayer: render } = load('./canvas-interaction-layer.tsx', {
    react: { memo: (component) => component, useMemo: (callback) => callback(), useRef(value) {
      const index = cursor++; if (!refs[index]) refs[index] = { current: value }; return refs[index];
    } },
    'react/jsx-runtime': runtime, 'react-native': { Platform: { OS: platform }, Pressable: 'Pressable', View: 'View' },
    '@/features/diy/document/queries': queries,
    './canvas-selection-overlay': { DiyEditorSelectionOverlay: 'Overlay' },
  });
  return (options) => { cursor = 0; return render(options); };
}
const interactionOptions = { backgroundElements: [a, { ...b, scene: 'background' }], foregroundElements: [],
  interactiveSceneKey: 'background', showBackgroundLayer: true, showForegroundLayer: true, transparentBackground: false,
  renderScale: 2, renderScaleY: 3, interactionScale: 4, canvasOffsetX: 5, canvasOffsetY: 6,
  onPressElement() {}, onBeginGesture() {}, onUpdateTransform() {}, onFinishGesture() {} };

test('A→失焦→B→A 保留命中节点 key 与浮层，选中层级随绘制顺序', () => {
  const render = interactionHarness();
  for (const selected of [a, undefined, { ...b, scene: 'background' }, a]) {
    const tree = render({ ...interactionOptions, selectedElementForOverlay: selected });
    const targets = nodes(tree, 'Pressable').filter(node => node.props.accessibilityLabel !== '画布空白区域');
    assert.deepEqual(targets.map((node) => node.key), ['a', 'b']);
    for (const node of targets) {
      assert.equal(node.props.collapsable, false);
      assert.equal(node.props.pointerEvents, node.key === selected?.id ? 'none' : 'auto');
    }
    const overlay = nodes(tree, 'Overlay')[0];
    assert.ok(overlay, '失焦不移除选中浮层');
    assert.equal(overlay.props.hidden, !selected);
    if (!selected) assert.equal(overlay.props.disabled, true);
    else {
      assert.equal(overlay.props.element.id, selected.id);
      assert.equal(overlay.props.bodyZIndex, selected.id === 'a' ? 1 : 2);
      assert.equal(overlay.props.controlsZIndex, 3);
    }
  }
});

test('双端命中时机、坐标映射和手势回调按原契约传递', () => {
  for (const platform of ['android', 'ios']) {
    const pressed = [], transformed = [], doubled = [];
    const render = interactionHarness(platform);
    const tree = render({ ...interactionOptions, selectedElementForOverlay: { ...b, scene: 'background' },
      onPressElement: (element) => pressed.push(element.id), onUpdateTransform: (patch) => transformed.push(patch),
      onDoubleTapFillImage: (id) => doubled.push(id) });
    const target = nodes(tree, 'Pressable').find(node => node.key === 'a');
    const event = platform === 'android' ? 'onPressIn' : 'onPress';
    target.props[event](); assert.deepEqual(pressed, ['a']);
    assert.equal(target.props[platform === 'android' ? 'onPress' : 'onPressIn'], undefined);
    assert.equal(target.props.style.left, 25); assert.equal(target.props.style.top, 66);
    assert.equal(target.props.style.width, 200); assert.equal(target.props.style.height, 600);
    assert.equal(target.props.style.transform[0].rotate, '30deg');
    const overlay = nodes(tree, 'Overlay')[0];
    assert.equal(overlay.props.gestureScale, 4);
    assert.equal(overlay.props.offsetX, 5);
    overlay.props.onUpdateTransform({ x: 80 }); overlay.props.onDoubleTap();
    assert.equal(transformed[0].x, 80); assert.deepEqual(doubled, ['b']);
  }
});

test('画布空白区域点击触发取消选择，位于元素下方且静态导出不创建', () => {
  const render = interactionHarness();
  let empty = 0;
  const tree = render({ ...interactionOptions, onPressEmpty: () => { empty++; } });
  const target = nodes(tree, 'Pressable').find(node => node.props.accessibilityLabel === '画布空白区域');
  assert.equal(target.props.style.zIndex, 0);
  assert.equal(target.props.style.inset, 0);
  target.props.onPress();
  assert.equal(empty, 1);
  const exporting = render({ ...interactionOptions, transparentBackground: true });
  assert.equal(nodes(exporting, 'Pressable').length, 0);
});

test('锁定元素禁用手势；静态导出不创建编辑命中目标', () => {
  const render = interactionHarness();
  const locked = render({ ...interactionOptions, selectedElementForOverlay: { ...a, locked: true } });
  assert.equal(nodes(locked, 'Overlay')[0].props.disabled, true);
  assert.equal(nodes(locked, 'Pressable').filter(node => node.props.accessibilityLabel !== '画布空白区域').length, 2, '锁定元素仍在常驻命中列表中');
  const exporting = render({ ...interactionOptions, transparentBackground: true, selectedElementForOverlay: undefined });
  assert.equal(nodes(exporting, 'Pressable').length, 0);
});

test('几何 fallback 以全视口坐标命中偏移、缩放及越界元素，空白仅失焦一次', () => {
  for (const platform of ['ios', 'android']) {
    const render = interactionHarness(platform);
    const pressed = [];
    let empty = 0;
    const outside = { ...a, transform: { x: -15, y: -10, width: 10, height: 10, rotation: 90 } };
    const tree = render({ ...interactionOptions, hitTestVariant: 'geometry',
      canvasOffsetX: 100, canvasOffsetY: 120, backgroundElements: [outside],
      onPressElement: (element) => pressed.push(element.id), onPressEmpty: () => { empty++; } });
    const target = nodes(tree, 'Pressable').find((node) => node.props.accessibilityLabel === '画布几何命中');
    assert.equal(target.props.style.inset, 0, '命中层覆盖整个编辑视口，包含壳体外部');
    // 逻辑 (-10,-5)，对应视口 (80,105)；原实现重复减偏移会漏选。
    target.props.onPressIn({ nativeEvent: { locationX: 80, locationY: 105 } });
    assert.deepEqual(pressed, ['a']);
    assert.equal(empty, 0);
    target.props.onPressIn({ nativeEvent: { locationX: 300, locationY: 300 } });
    assert.equal(empty, 1);
    assert.deepEqual(pressed, ['a']);
  }
});

test('几何 fallback 保留高于选中浮层的命中节点，切选/失焦后层序正确', () => {
  const render = interactionHarness();
  const pressed = [];
  const options = { ...interactionOptions, hitTestVariant: 'geometry',
    onPressElement: (element) => pressed.push(element.id), onPressEmpty() {} };
  for (const selected of [a, { ...b, scene: 'background' }, undefined, a]) {
    const tree = render({ ...options, selectedElementForOverlay: selected });
    const targets = nodes(tree, 'Pressable').filter((node) => node.key);
    assert.deepEqual(targets.map((node) => node.key), ['a', 'b'], '原生节点 key 常驻');
    assert.equal(targets[0].props.pointerEvents, 'none');
    assert.equal(targets[1].props.pointerEvents, selected?.id === 'a' ? 'auto' : 'none');
    if (selected?.id === 'a') {
      const overlay = nodes(tree, 'Overlay')[0];
      assert.ok(targets[1].props.style.zIndex > overlay.props.bodyZIndex);
      assert.ok(overlay.props.controlsZIndex > targets[1].props.style.zIndex);
      targets[1].props.onPressIn();
    }
  }
  assert.deepEqual(pressed, ['b', 'b']);
});

test('几何 fallback 使用显示中的临时变换，过滤隐藏/非活动场景并隔离导出', () => {
  const render = interactionHarness();
  const pressed = [];
  let empty = 0;
  const moved = { ...a, transform: { x: 150, y: 200, width: 20, height: 30, rotation: 0 } };
  const options = { ...interactionOptions, hitTestVariant: 'geometry', selectedElementForOverlay: moved,
    backgroundElements: [a, { ...moved, id: 'hidden', visible: false }, { ...moved, id: 'other', scene: 'foreground' }],
    onPressElement: (element) => pressed.push(element.id), onPressEmpty: () => { empty++; } };
  const tree = render(options);
  const target = nodes(tree, 'Pressable').find((node) => node.props.accessibilityLabel === '画布几何命中');
  target.props.onPressIn({ nativeEvent: { locationX: 325, locationY: 651 } });
  assert.deepEqual(pressed, ['a']);
  target.props.onPressIn({ nativeEvent: { locationX: 105, locationY: 156 } });
  assert.equal(empty, 1, '旧位置已失效');
  assert.equal(nodes(render({ ...options, transparentBackground: true }), 'Pressable').length, 0);
  assert.equal(nodes(render({ ...options, interactiveSceneKey: undefined }), 'Pressable').length, 0);
});

function overlayHarness() {
  let calls = 0, received;
  const gestures = { rootGesture: {}, resizeGesture: {}, rotateHandleGesture: {} };
  const { DiyEditorSelectionOverlay: render } = load('./canvas-selection-overlay.tsx', {
    'react/jsx-runtime': runtime, 'react-native': { Pressable: 'Pressable', View: 'View' },
    'react-native-gesture-handler': { GestureDetector: 'GestureDetector' },
    'react-native-svg': { __esModule: true, default: 'Svg', Rect: 'Rect' },
    '@/components/diy-editor/diy-editor-icons': {
      DiySelectionDeleteHandleIcon: 'DeleteIcon', DiySelectionResizeHandleIcon: 'ResizeIcon',
      DiySelectionRotateHandleIcon: 'RotateIcon',
    },
    './use-canvas-selection-gestures': { DIY_SELECTION_HANDLE_TOUCH_SIZE: 32,
      useCanvasSelectionGestures(props) { calls++; received = props; return gestures; } },
  });
  return { render, gestures, get calls() { return calls; }, get props() { return received; } };
}

test('低层选中时仅操作手柄高于覆盖图层，主体仍低于上层点选区域，两种命中均适用', () => {
  for (const platform of ['ios', 'android']) for (const hitTestVariant of ['pressable', 'geometry']) {
    const selected = { ...a, transform: { x: 10, y: 20, width: 100, height: 100, rotation: 0 } };
    const covering = { ...selected, id: 'covering', name: '上层图片', transform: { x: 0, y: 0, width: 200, height: 200, rotation: 0 } };
    const log = [];
    const tree = interactionHarness(platform)({ ...interactionOptions, hitTestVariant,
      backgroundElements: [selected, covering], selectedElementForOverlay: selected,
      onPressElement: (element) => log.push(['select', element.id]),
      onDeleteSelected: () => log.push(['delete', selected.id]) });
    const upper = nodes(tree, 'Pressable').find((node) => node.key === covering.id);
    const h = overlayHarness();
    const actual = h.render(nodes(tree, 'Overlay')[0].props);
    const [body, controls] = actual.props.children;
    assert.ok(body.props.style.zIndex < upper.props.style.zIndex, '主体不可盖住上层图片');
    assert.ok(controls.props.style.zIndex > upper.props.style.zIndex, '手柄不可被上层图片盖住');
    assert.equal(controls.props.pointerEvents, 'box-none', '手柄之外不拦截上层图片');
    const del = nodes(controls, 'Pressable')[0];
    del.props.onPress();
    assert.deepEqual(log, [['delete', selected.id]], '操作手柄不触发图层切选');
    upper.props[platform === 'android' ? 'onPressIn' : 'onPress']();
    assert.deepEqual(log.at(-1), ['select', covering.id]);
    assert.equal(h.calls, 1, '拆分绘制仍只创建一份手势会话');
    const handlers = nodes(actual, 'GestureDetector');
    assert.equal(handlers[0].props.gesture, h.gestures.rootGesture);
    assert.equal(handlers[1].props.gesture, h.gestures.resizeGesture);
    assert.equal(handlers[2].props.gesture, h.gestures.rotateHandleGesture);
  }
});

test('独立手柄随缩放、偏移和旋转保持在选中框角点，图标保持正向', () => {
  const h = overlayHarness();
  for (const rotation of [0, 90]) {
    const element = { ...a, transform: { x: 10, y: 20, width: 100, height: 50, rotation, flipX: true } };
    const tree = h.render({ ...interactionOptions, element, renderScale: 2, offsetX: 5, offsetY: 6, onDelete() {} });
    const controls = tree.props.children[1];
    const targets = [nodes(controls, 'Pressable')[0], ...nodes(controls, 'View').filter((node) => node.props.accessibilityLabel)];
    const centers = rotation === 0 ? [[25, 46], [225, 46], [225, 146]] : [[175, -4], [175, 196], [75, 196]];
    targets.forEach((target, i) => {
      const [size, position] = target.props.style;
      assert.equal(size.width, 32); assert.equal(size.height, 32);
      assert.ok(Math.abs(position.left + 16 - centers[i][0]) < 0.001);
      assert.ok(Math.abs(position.top + 16 - centers[i][1]) < 0.001);
      assert.equal(position.transform, undefined, '正向手柄不跟随图片镜像/旋转');
    });
  }
});

test('失焦时独立手柄不可触摸，锁定仍传递给唯一手势会话', () => {
  const h = overlayHarness();
  const tree = h.render({ ...interactionOptions, element: a, hidden: true, disabled: true });
  assert.equal(tree.props.children[1].props.pointerEvents, 'none');
  assert.equal(tree.props.children[1].props.style.opacity, 0);
  assert.equal(h.props.disabled, true);
  assert.equal(nodes(tree, 'GestureDetector')[0].props.children.props.pointerEvents, 'none');
});
