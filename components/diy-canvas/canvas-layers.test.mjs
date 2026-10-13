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
const queries = load('../../features/diy/document/queries.ts', { './constants': load('../../features/diy/document/constants.ts') });
const jsx = (type, props, key) => ({ type, props, key });
const runtime = { jsx, jsxs: jsx, Fragment: 'Fragment' };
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
const a = { id: 'a', assetId: 'a', name: 'A', type: 'image', visible: true, scene: 'background',
  transform: { x: 10, y: 20, width: 100, height: 200, rotation: 30 } };
const b = { ...a, id: 'b', assetId: 'b', name: 'B', scene: 'foreground' };

test('RN 图片导出先适配逻辑比例；矩形描边内缘与 SVG 图片边界一致', () => {
  const { DiyCanvasElement } = load('./canvas-native-element.tsx', {
    react: { memo: (component) => component }, 'react/jsx-runtime': runtime,
    'react-native': { Image: 'Image', Pressable: 'Pressable', Text: 'Text', View: 'View' },
    '@/features/diy/font/variation': {},
    '@/components/diy-editor/diy-cutout-outline': { DiyCutoutOutline: 'CutoutOutline' },
    '@/components/diy-editor/diy-variable-font-text': {},
  });
  for (const type of ['image', 'cutout']) {
    const tree = DiyCanvasElement({ element: { ...a, type, outlineWidth: 4, outlineColor: '#7DCF72',
      contentMode: 'contain', transform: { ...a.transform, flipY: true } },
    assetUri: 'original', renderScale: 2, renderScaleY: 3, layerOpacity: 1 });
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
    }
    assert.equal(nodes(tree, 'Image')[0].props.resizeMode, 'contain');
  }
});
const native = load('./canvas-native-layers.tsx', {
  react: { memo: (component) => component, useCallback: (callback) => callback }, 'react/jsx-runtime': runtime,
  'react-native': { Image: 'Image', View: 'View' },
  './canvas-native-element': { DiyCanvasElement: 'Element' }, './rendered-element': rendered,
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
  assert.deepEqual(elements.map((node) => node.key), ['background-layer-slot-0', 'foreground-layer-slot-0']);
  for (const node of elements) {
    assert.equal(node.props.offsetX, 80); assert.equal(node.props.offsetY, 90);
    assert.equal(node.props.renderScale, 10); assert.equal(node.props.renderScaleY, 9);
    assert.equal(node.props.ignoreOpacity, true);
  }
  assert.equal(elements[0].props.layerOpacity, 0.4);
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
    const targets = nodes(tree, 'Pressable');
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
      const host = nodes(tree, 'View').find((node) => node.props.children === overlay);
      assert.equal(host.props.style.zIndex, selected.id === 'a' ? 1 : 2);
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
    const target = nodes(tree, 'Pressable')[0];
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

test('锁定元素禁用手势；静态导出不创建编辑命中目标', () => {
  const render = interactionHarness();
  const locked = render({ ...interactionOptions, selectedElementForOverlay: { ...a, locked: true } });
  assert.equal(nodes(locked, 'Overlay')[0].props.disabled, true);
  assert.equal(nodes(locked, 'Pressable').length, 2, '锁定元素仍在常驻命中列表中');
  const exporting = render({ ...interactionOptions, transparentBackground: true, selectedElementForOverlay: undefined });
  assert.equal(nodes(exporting, 'Pressable').length, 0);
});
