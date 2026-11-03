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
const readinessKeys = load('./use-canvas-node-readiness.ts', { react: {} });
const jsx = (type, props, key) => ({ type, props, key });
const stableOnNodeState = () => {};
const platform = { OS: 'ios' };
const shared = {
  'react-native': { Platform: platform },
  react: { memo: (component) => component, useState: value => [value, () => {}], useEffect: (callback) => callback(), useCallback: (callback) => callback, useRef: (value) => ({ current: value }), useMemo: (callback) => callback(), useId: () => ':test:' },
  'react/jsx-runtime': { jsx, jsxs: jsx },
  './canvas-ready-image': { CanvasReadySvgImage: 'Image' },
  './use-canvas-node-readiness': { ...readinessKeys, useCanvasNodeReadiness: () => ({ ready: true, onNodeState: stableOnNodeState }), useCanvasNodeReporter: () => () => {} },
  'react-native-svg': { __esModule: true, default: 'Svg', G: 'G', Image: 'Image', Rect: 'Rect',
    Text: 'Text', TSpan: 'TSpan', Mask: 'Mask', Defs: 'Defs', ClipPath: 'ClipPath', Path: 'Path' },
};
const { DiyCanvasSvgElement: element } = load('./canvas-svg-element.tsx', {
  ...shared, '@/api': { debugLog() {} }, '@/features/diy/font/variation': { getDiyRenderedFontWeight: (_family, weight) => weight },
  '@/features/diy/document/text-layout': load('../../features/diy/document/text-layout.ts', { './constants': load('../../features/diy/document/constants.ts') }),
  '@/components/diy-canvas/cutout-outline': { DiyCutoutOutline: 'Outline' },
});
const rendered = load('./rendered-element.ts');
const constants = load('../../features/diy/document/constants.ts');
const textLayout = load('../../features/diy/document/text-layout.ts', { './constants': constants });
const variantKey = (uri, x, y) => uri + ':' + Number(x) + ':' + Number(y);
let previewMap, requestedPreviewUris = [];
const { DiyCanvasSvgLayers: render } = load('./canvas-svg-layers.tsx', {
  './canvas-preview-element': { DiyCanvasPreviewElement: element },
  ...shared, './use-canvas-preview-uris': { useCanvasPreviewUris: (uris) => { requestedPreviewUris = uris; return previewMap ?? Object.fromEntries(uris.map((uri) => [uri, uri])); } }, './rendered-element': rendered, './canvas-svg-element': { DiyCanvasSvgElement: element },
  '@/features/diy/document/constants': constants,
  '@/features/diy/document/text-layout': textLayout,
  '@/features/diy/image/flipped-image-cache': { getDiyFlippedImageVariantKey: variantKey },
});
function nodes(tree, type) {
  const result = [];
  function visit(node) {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    if (node.type === type) result.push(node);
    visit(node.props?.children);
  }
  visit(tree); return result;
}
function expand(node) {
  if (Array.isArray(node)) return node.map(expand);
  if (!node || typeof node !== 'object') return node;
  if (typeof node.type === 'function') return expand(node.type(node.props));
  return { ...node, props: { ...node.props, children: expand(node.props.children) } };
}
const a = { id: 'a', assetId: 'a', name: 'A', type: 'image', visible: true, scene: 'background', contentMode: 'cover',
  opacity: 0.1, transform: { x: 10, y: 20, width: 100, height: 200, rotation: 30 } };
const b = { ...a, id: 'b', assetId: 'b', scene: 'foreground' };
const options = { backgroundScene: { elements: [a] }, foregroundScene: { elements: [b] },
  assetUriMap: { a: 'original-a', b: 'original-b' }, flippedAssetUriMap: {},
  width: 460, height: 948, viewportWidth: 600, viewportHeight: 1100, canvasOffsetX: 40, canvasOffsetY: 60,
  renderScale: 2, maskSource: { uri: 'mask' }, innerClip: { x: 2, y: 3, width: 226, height: 468, radius: 12 },
  showBackgroundLayer: true, showForegroundLayer: true, backgroundLayerOpacity: 0.4,
  showRingLayer: true, ringImageUri: 'ring' };

test('SVG 保留逻辑坐标、Alpha/内轮廓/越界遮罩和磁环层序；隐藏元素不绘制', () => {
  const tree = expand(render({ ...options, overflowPreviewElement: a }));
  assert.equal(tree.props.pointerEvents, 'none'); assert.equal(tree.key, undefined);
  assert.equal(tree.props.viewBox, '0 0 600 1100');
  const masks = nodes(tree, 'Mask');
  assert.equal(masks.length, 2);
  assert.equal(masks[0].props.x, -20); assert.equal(masks[0].props.y, -30);
  assert.equal(masks[0].props.width, 300); assert.equal(masks[0].props.height, 550);
  assert.equal(masks[1].props.width, constants.DIY_CANVAS_WIDTH); assert.equal(masks[1].props.height, constants.DIY_CANVAS_HEIGHT);
  assert.equal(nodes(tree, 'ClipPath')[0].props.children.props.rx, 12);
  assert.ok(nodes(tree, 'G').some((node) => node.props.transform === 'translate(40 60) scale(2 2)'));
  const canvasGroup = nodes(tree, 'G').find((node) => node.props.transform === 'translate(40 60) scale(2 2)');
  const mainGroup = canvasGroup?.props.children?.find?.((child) => child?.props?.mask?.includes?.('diy-case-mask'));
  assert.equal(mainGroup?.props.clipPath, undefined, '主图不能重复套用线稿内侧圆角裁剪');
  const mainOrder = (opts) => nodes(expand(render(opts)), 'Image').map((node) => node.props.href.uri).filter((uri) => uri !== 'mask');
  assert.deepEqual(mainOrder(options), ['original-a', 'ring', 'original-b']);
  assert.deepEqual(mainOrder({ ...options, ringAboveForeground: true }), ['original-a', 'original-b', 'ring']);
  assert.deepEqual(mainOrder({ ...options, backgroundScene: { elements: [{ ...a, visible: false }] } }), ['ring', 'original-b']);
  const layers = nodes(tree, 'G').filter((node) => node.key?.includes('main:') || node.key?.includes('overflow:'));
  assert.deepEqual(layers.map((node) => node.props.opacity), [0.3, 1, 1]);
  assert.ok(nodes(tree, 'G').some(node => node.props.opacity === 0.4 && nodes(node, 'Image').some(image => image.props.href.uri === 'original-a')));
});

test('线稿外轮廓独立于真机图，主图与越界辅助共用互补边界，镜头区域仍显示设计', () => {
  const silhouettePath = 'M0 0L0 460L220 460L220 0Z';
  const tree = expand(render({ ...options, innerClip: { ...options.innerClip, silhouettePath }, overflowPreviewElement: a }));
  const masks = nodes(tree, 'Mask');
  assert.equal(masks.length, 2);
  assert.equal(nodes(masks[0], 'Path')[0].props.d, silhouettePath);
  assert.equal(nodes(masks[0], 'Path')[0].props.fill, '#000000');
  assert.equal(nodes(masks[1], 'Path')[0].props.d, silhouettePath);
  assert.equal(nodes(masks[1], 'Path')[0].props.fill, '#FFFFFF');
  assert.equal(nodes(masks[1], 'Image').length, 0, '真机图的透明边缘不能参与裁切');
  assert.ok(!requestedPreviewUris.includes('mask'), '不准备已被替代的真机蒙版');
  const images = nodes(tree, 'Image').map(node => node.props.href.uri);
  assert.ok(images.includes('original-a') && images.includes('original-b'));
});

test('越界副本实时缩放及松手提交后，主图与越界图片都保持原节点', () => {
  for (const scene of ['background', 'foreground']) {
    const saved = { ...a, scene, transform: { ...a.transform, x: -30, width: 100, height: 200 } };
    const base = { ...options, usePreviewAssets: true,
      backgroundScene: { elements: scene === 'background' ? [saved] : [] },
      foregroundScene: { elements: scene === 'foreground' ? [saved] : [] } };
    const draw = (source, transform) => {
      const tree = render({ ...base,
        [scene + 'Scene']: { elements: [source] },
        // 宿主传来的越界副本已合并 activeTransformOverride，并非草稿原元素。
        overflowPreviewElements: [{ ...source, transform: transform ?? source.transform }],
        activeTransformOverride: transform ? { elementId: source.id, transform } : undefined,
      });
      return nodes(tree, element).filter(node => node.props.element.id === source.id).map(node => ({
        prefix: node.props.keyPrefix,
        key: nodes(expand(node), 'Image')[0].props.nodeKey,
        transform: nodes(expand(node), 'G').find(group => typeof group.props.transform === 'string' &&
          group.props.transform.startsWith('translate(') && !group.props.transform.includes('rotate('))?.props.transform,
      }));
    };
    const initial = draw(saved, saved.transform);
    assert.equal(initial.length, 2);
    for (const width of [80, 120, 160, 200]) {
      const frame = draw(saved, { ...saved.transform, x: -width / 2, width, height: width * 2 });
      assert.deepEqual(frame.map(node => node.key), initial.map(node => node.key),
        '缩放每帧不能重建越界图片节点');
      assert.ok(frame.every(node => node.transform ===
        `translate(${-width / 2} ${saved.transform.y}) scale(${width / 1024} ${width * 2 / 2048})`), '画面仍随实时变换缩放');
    }
    const committed = { ...saved, transform: { ...saved.transform, width: 200, height: 400 } };
    const after = draw(committed);
    assert.deepEqual(after.map(node => node.key), initial.map(node => node.key),
      '松手提交不能重建图片并造成闪烁');
    const moved = draw(committed, { ...committed.transform, x: -90, y: -40 });
    assert.deepEqual(moved.map(node => node.key), after.map(node => node.key), '移动不刷新纹理');
  }
});

test('SVG 三种翻转仅消费就绪变体，不重复镜像；文字保留镜像与对齐', () => {
  for (const [flipX, flipY] of [[true, false], [false, true], [true, true]]) {
    const flipped = { ...a, transform: { ...a.transform, flipX, flipY } };
    const opts = { ...options, backgroundScene: { elements: [flipped] }, showForegroundLayer: false, showRingLayer: false };
    assert.equal(nodes(expand(render(opts)), 'Image').filter((node) => node.props.href.uri !== 'mask').length, 0);
    const ready = expand(render({ ...opts, flippedAssetUriMap: { [variantKey('original-a', flipX, flipY)]: 'baked' } }));
    const image = nodes(ready, 'Image').find((node) => node.props.href.uri === 'baked');
    assert.equal(image.props.preserveAspectRatio, 'xMidYMid slice');
    const group = nodes(ready, 'G').find((node) => node.key?.startsWith('main:a:'));
    assert.equal(group.props.transform, 'translate(60 120) rotate(30) scale(1 1) translate(-60 -120)');
  }
  for (const [align, x, anchor] of [['left', 10, 'start'], ['center', 60, 'middle'], ['right', 110, 'end']]) {
    const text = { ...a, type: 'text', align, text: '测试', fontSize: 20, fontWeight: '700', color: '#123456',
      transform: { ...a.transform, flipX: true } };
    const tree = element({ element: text, layerOpacity: 1, keyPrefix: 'main' });
    assert.ok(tree.props.transform.includes('scale(-1 1)'));
    assert.equal(nodes(tree, 'Text')[0].props.x, x); assert.equal(nodes(tree, 'Text')[0].props.textAnchor, anchor);
    assert.equal(nodes(tree, 'Text')[0].props.y, 127);
  }
});

test('SVG 图片矩形描边与抠图 Alpha 描边保持分开', () => {
  const outlined = { ...a, outlineWidth: 4, outlineColor: '#ffffff' };
  const image = element({ element: outlined, layerOpacity: 1, keyPrefix: 'main', uri: 'image' });
  assert.equal(nodes(image, 'Rect')[0].props.x, 8); assert.equal(nodes(image, 'Rect')[0].props.width, 104);
  const cutout = element({ element: { ...outlined, type: 'cutout' }, layerOpacity: 1, keyPrefix: 'main', uri: 'alpha' });
  assert.equal(nodes(cutout, 'Rect').length, 0);
  const outline = nodes(cutout, 'Outline')[0];
  assert.equal(outline.props.uri, 'alpha'); assert.equal(outline.props.asSvgLayer, true);
  assert.equal(outline.props.x, 10); assert.equal(outline.props.contentMode, 'cover');

});

test('iOS 重入小尺寸图片后放大，只变换显示矩阵，保持高清图片布局尺寸及节点身份', () => {
  for (const contentMode of ['contain', 'cover']) {
    for (const type of ['image', 'cutout']) {
      for (const prefix of ['main', 'overflow']) {
        const source = { ...a, type, contentMode, outlineWidth: 3, outlineColor: '#fff' };
        let initialImage;
        for (const width of [20, 40, 100, 199.99999999999997, 200]) {
          const transform = { ...source.transform, x: -width / 2, y: -10, width, height: width * 2 };
          const tree = element({ element: { ...source, transform }, uri: 'original-a',
            useStableImageViewport: true, layerOpacity: 0.3, keyPrefix: prefix });
          const image = nodes(tree, 'Image')[0];
          initialImage ??= image;
          assert.equal(image.props.width, 1024, '解码布局不能从已保存的小尺寸开始');
          assert.equal(image.props.height, 2048);
          assert.equal(image.props.nodeKey, initialImage.props.nodeKey, '手势中不重挂图片');
          assert.deepEqual(image.props.href, initialImage.props.href, '手势中不换素材');
          assert.equal(image.props.x, 0);
          assert.equal(image.props.y, 0);
          assert.equal(image.props.preserveAspectRatio, contentMode === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet');
          const mapped = nodes(tree, 'G').find(group => group.props.children === image);
          assert.equal(mapped.props.transform,
            `translate(${-width / 2} -10) scale(${width / 1024} ${width * 2 / 2048})`);
          const outline = nodes(tree, type === 'image' ? 'Rect' : 'Outline')[0];
          assert.equal(outline.props.x, type === 'image' ? -width / 2 - 1.5 : -width / 2,
            '描边继续使用草稿坐标，不跟随图片固定坐标系放大');
        }
      }
    }
  }
});

test('固定图片坐标系仅作用于 iOS 编辑预览，Android 和原图导出保留原有尺寸', () => {
  try {
    for (const os of ['ios', 'android']) {
      platform.OS = os;
      for (const useStableImageViewport of [false, true]) {
        const tree = element({ element: a, uri: 'original-a', layerOpacity: 1,
          keyPrefix: 'main', useStableImageViewport });
        const image = nodes(tree, 'Image')[0];
        const stable = os === 'ios' && useStableImageViewport;
        assert.equal(image.props.width, stable ? 1024 : a.transform.width);
        assert.equal(image.props.height, stable ? 2048 : a.transform.height);
        assert.equal(image.props.x, stable ? 0 : a.transform.x);
        assert.equal(image.props.y, stable ? 0 : a.transform.y);
      }
    }
  } finally {
    platform.OS = 'ios';
  }
});

test('待切换图片及描边在叶子节点隐藏，异步加载不能提前露出；正常透明度只合成一次', () => {
  for (const type of ['image', 'cutout']) {
    const outlined = { ...a, type, outlineWidth: 4, outlineColor: '#fff' };
    for (const layerOpacity of [0, 0.3, 1]) {
      const tree = element({ element: outlined, layerOpacity, keyPrefix: 'main', uri: 'pending' });
      const contentOpacity = layerOpacity === 0 ? 0 : 1;
      assert.equal(tree.props.opacity, layerOpacity);
      assert.equal(nodes(tree, 'Image')[0].props.opacity, contentOpacity);
      assert.equal(nodes(tree, type === 'cutout' ? 'Outline' : 'Rect')[0].props.opacity, contentOpacity);
    }
  }
});

test('文字描边复用相同分行、字重和基线，先描边后填充且随文字缩放', () => {
  const text = { ...a, type: 'text', text: '刻爱记\nAb 123', layoutLines: ['刻爱记', 'Ab 123'], align: 'center',
    color: '#123456', fontSize: 20, fontWeight: '700', textScale: 2, outlineColor: '#ff0000' };
  for (const width of [0, 0.4, 0.8, 1.2, 1.6, 2]) {
    const tree = element({ element: { ...text, outlineWidth: width }, layerOpacity: 1, keyPrefix: 'export' });
    const texts = nodes(tree, 'Text');
    assert.equal(texts.length, width > 0 ? 2 : 1);
    const fill = texts.at(-1);
    assert.equal(fill.props.fill, text.color);
    assert.equal(fill.props.strokeWidth, 0);
    if (width > 0) {
      assert.equal(texts[0].props.stroke, text.outlineColor);
      assert.equal(texts[0].props.strokeWidth, width * 4);
      assert.deepEqual(nodes(texts[0], 'TSpan').map(node => node.props), nodes(fill, 'TSpan').map(node => node.props));
      assert.equal(texts[0].props.fontSize, fill.props.fontSize);
      assert.equal(texts[0].props.fontWeight, fill.props.fontWeight);
    }
  }
});

test('拖动 A 或更新其他翻转 URI 不改变 B 的 memo 输入；图层自身更新仍传递', () => {
  const before = nodes(render(options), element);
  const after = nodes(render({ ...options, activeTransformOverride: { elementId: a.id, transform: { ...a.transform, x: 80 } },
    flippedAssetUriMap: { unused: 'other-variant' } }), element);
  const propsEqual = (left, right) => Object.keys(left).length === Object.keys(right).length &&
    Object.keys(left).every((key) => Object.is(left[key], right[key]));
  assert.equal(before[1].key, after[1].key);
  assert.equal(propsEqual(before[1].props, after[1].props), true, 'B 满足默认 React.memo 浅比较跳过条件');
  assert.equal(after[0].props.element.transform.x, 80);
  const changed = nodes(render({ ...options, assetUriMap: { ...options.assetUriMap, b: 'new-b' } }), element);
  assert.equal(propsEqual(before[1].props, changed[1].props), false);
  assert.equal(changed[1].props.uri, 'new-b');
  assert.ok(!('assetUriMap' in before[1].props));
  assert.ok(!('flippedAssetUriMap' in before[1].props));
});


test('绘制面支持图片与文字越界副本，解析期间使用逻辑矩形兜底', () => {
  const text = { ...b, type: 'text', text: '越界文字', fontSize: 20, align: 'left', fontWeight: '400' };
  for (const innerClip of [undefined, options.innerClip]) {
    const tree = expand(render({ ...options, innerClip, overflowPreviewElements: [a, text] }));
    const overflow = nodes(tree, 'G').filter((node) => node.key?.startsWith('overflow:'));
    assert.equal(overflow.length, 2);
    assert.deepEqual(overflow.map((node) => node.props.opacity), [0.3, 0.3]);
    const mask = nodes(tree, 'Mask').find((node) => node.props.id.includes('overflow'));
    assert.equal(mask.props.maskType, 'luminance', '黑色区域必须挖空，不使用黑白同样不透明的 Alpha 遮罩');
    assert.equal(mask.props.children[1].props.width, innerClip?.width ?? constants.DIY_CANVAS_WIDTH);
  }
});


test('可见 SVG 的图像和蒙版用受控预览，隐藏/废弃素材不请求；原图映射不修改', () => {
  previewMap = { 'original-a': 'preview-a', mask: 'preview-mask', ring: 'preview-ring' };
  const uris = { ...options.assetUriMap, retired: 'retired-original' };
  const tree = expand(render({ ...options, assetUriMap: uris, showForegroundLayer: false }));
  assert.deepEqual(nodes(tree, 'Image').map((node) => node.props.href.uri), ['preview-mask', 'preview-a', 'preview-ring']);
  assert.ok(!requestedPreviewUris.includes('retired-original'));
  assert.ok(!requestedPreviewUris.includes('original-b'));
  assert.equal(uris.a, 'original-a');
  previewMap = undefined;
});

test('宿主仅给当前可见选中元素展示越界，失焦/导出/非活动场景不展示', () => {
  const source = ts.createSourceFile('canvas.tsx', readFileSync(new URL('./canvas.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let initializer;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'overflowPreviewElements') initializer = node.initializer.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source); assert.ok(initializer);
  const get = (selected, options = {}) => JSON.parse(JSON.stringify(runInNewContext(initializer, {
    showOverflowPreview: true, transparentBackground: false, interactiveSceneKey: 'background',
    selectedElementForOverlay: selected, ...options,
  })));
  assert.deepEqual(get(a), [a]);
  assert.deepEqual(get({ ...a, type: 'text' }), [{ ...a, type: 'text' }]);
  for (const selected of [undefined, { ...a, visible: false }, b]) assert.deepEqual(get(selected), []);
  assert.deepEqual(get(a, { transparentBackground: true }), []);
  assert.deepEqual(get(a, { showOverflowPreview: false }), []);
});


test('首次资源批次未就绪不挂载原图；受控资源齐备后才绘制', () => {
  const ready = [];
  const props = { ...options, onPreviewReadyChange: value => ready.push(value) };
  previewMap = {};
  assert.equal(render(props), null);
  assert.equal(ready.at(-1), false, 'SVG 尚未绘制时宿主不能宣告就绪');
  previewMap = { 'original-a': 'preview-a', 'original-b': 'preview-b', mask: 'preview-mask', ring: 'preview-ring' };
  assert.deepEqual(nodes(expand(render(props)), 'Image').map((node) => node.props.href.uri),
    ['preview-mask', 'preview-a', 'preview-ring', 'preview-b']);
  assert.equal(ready.at(-1), true);
  previewMap = undefined;
});

function readinessHarness(preview = false) {
  let states = {};
  const ready = [];
  const react = { ...shared.react, useState: () => [states, update => { states = update(states); }] };
  const realReadiness = load('./use-canvas-node-readiness.ts', { react });
  const { DiyCanvasSvgLayers } = load('./canvas-svg-layers.tsx', {
    './canvas-preview-element': { DiyCanvasPreviewElement: element },
    ...shared, react, './use-canvas-node-readiness': realReadiness,
    './use-canvas-preview-uris': { useCanvasPreviewUris: (uris, enabled) => {
      assert.equal(enabled, preview);
      return Object.fromEntries(uris.map(uri => [uri, 'preview:' + uri]));
    } },
    './rendered-element': rendered, './canvas-svg-element': { DiyCanvasSvgElement: element },
    '@/features/diy/document/constants': constants,
    '@/features/diy/image/flipped-image-cache': { getDiyFlippedImageVariantKey: variantKey },
  });
  const draw = props => DiyCanvasSvgLayers({ ...props, usePreviewAssets: preview, onPreviewReadyChange: value => ready.push(value) });
  const pending = new Map();
  const register = tree => {
    for (const node of [...nodes(expand(tree), 'Image'), ...nodes(expand(tree), 'Outline')]) {
      if (!node.props.nodeKey || pending.has(node.props.nodeKey)) continue;
      const token = {};
      pending.set(node.props.nodeKey, { node, token });
      node.props.onNodeState(node.props.nodeKey, token, false);
    }
  };
  const complete = key => {
    const { node, token } = pending.get(key);
    node.props.onNodeState(key, token, true);
  };
  return { draw, ready, register, complete, pending };
}

test('SVG 原图重复图层逐节点加载；图片、描边、蒙版、磁环都提交后才可截图', () => {
  const h = readinessHarness();
  const cutout = { ...a, type: 'cutout', outlineWidth: 3, outlineColor: '#fff', transform: { ...a.transform, flipX: true } };
  const props = { ...options, backgroundScene: { elements: [cutout, { ...cutout, id: 'copy' }] },
    assetUriMap: { a: 'same-original', b: 'original-b' }, renderScaleY: 3 };
  const tree = h.draw(props);
  assert.ok(tree, '先挂载节点才能收到图片加载回调');
  assert.equal(h.ready.at(-1), false);
  h.register(tree);
  const keys = [...h.pending.keys()];
  const first = keys.find(key => key.includes('same-original'));
  h.complete(first); h.draw(props);
  assert.equal(h.ready.at(-1), false, '一个副本就绪不能替另一个副本解锁');
  keys.filter(key => key !== first).forEach(key => h.complete(key));
  h.draw(props); assert.equal(h.ready.at(-1), true);
  const image = nodes(expand(tree), 'Image').find(node => node.props.href?.uri === 'same-original');
  assert.ok(image, '原图模式不消费低清预览');
  assert.ok(nodes(tree, 'G').some(node => node.props.transform === 'translate(40 60) scale(2 3)'));
  h.draw({ ...props, assetUriMap: { a: 'replacement', b: 'original-b' } });
  assert.equal(h.ready.at(-1), false);
  h.complete(first); h.draw({ ...props, assetUriMap: { a: 'replacement', b: 'original-b' } });
  assert.equal(h.ready.at(-1), false, '旧 URI 的回调不能放行新节点');
  h.draw({ ...props, assetUriMap: { b: 'original-b' } });
  assert.equal(h.ready.at(-1), false, '缺原图映射不能截空图');
});

test('预览缓存齐备也必须逐节点等待；新副本与描边样式变化重新阻断就绪', () => {
  const h = readinessHarness(true);
  const cutout = { ...a, type: 'cutout', outlineWidth: 3, outlineColor: '#fff', transform: { ...a.transform, flipX: true } };
  const props = { ...options, backgroundScene: { elements: [cutout] },
    flippedAssetUriMap: { [variantKey('original-a', true, false)]: 'flipped-a' } };
  let tree = h.draw(props); h.register(tree);
  assert.equal(h.ready.at(-1), false);
  assert.equal(nodes(tree, element)[0].props.uri, 'preview:flipped-a');
  [...h.pending.keys()].forEach(h.complete);
  h.draw(props); assert.equal(h.ready.at(-1), true);
  const added = { ...props, backgroundScene: { elements: [cutout, { ...cutout, id: 'copy' }] } };
  tree = h.draw(added); assert.equal(h.ready.at(-1), false);
  h.register(tree); [...h.pending.keys()].forEach(h.complete);
  h.draw(added); assert.equal(h.ready.at(-1), true);
  const restyled = { ...added, outlinePreview: { elementId: 'copy', outlineWidth: 8, outlineColor: '#ff0000' } };
  const previousKeys = new Set(h.pending.keys());
  tree = h.draw(restyled);
  assert.equal(h.ready.at(-1), false, '旧描边提交不能代替新样式');
  h.register(tree);
  const newKeys = [...h.pending.keys()].filter(key => !previousKeys.has(key));
  assert.equal(newKeys.length, 1, '只等待新的描边节点，不重新加载图片');
  assert.equal(JSON.parse(newKeys[0])[0], 'outline');
  h.complete(newKeys[0]); h.draw(restyled);
  assert.equal(h.ready.at(-1), true);
});

test('SVG 原图图片、抠图、贴纸三种镜像方向保持草稿变换', () => {
  for (const type of ['image', 'cutout']) {
    for (const [flipX, flipY] of [[true, false], [false, true], [true, true]]) {
      const tree = element({ element: { ...a, type, transform: { ...a.transform, flipX, flipY } },
        layerOpacity: 1, keyPrefix: 'export', uri: 'original', imageFlipBaked: false });
      assert.ok(tree.props.transform.includes('scale(' + (flipX ? -1 : 1) + ' ' + (flipY ? -1 : 1) + ')'));
      assert.equal(nodes(tree, 'Image')[0].props.href.uri, 'original');
      assert.equal(tree.props.opacity, 1, '导出忽略元素编辑态透明度');
    }
  }
});

test('描边开关、改色和粗细不重建原图，复制保留原层并独立登记新图片', () => {
  for (const type of ['image', 'cutout']) {
    const props = { element: { ...a, type }, layerOpacity: 1, keyPrefix: 'main', uri: 'same-cutout' };
    const before = element(props);
    for (const outline of [{ outlineWidth: 4, outlineColor: '#fff' },
      { outlineWidth: 8, outlineColor: '#f00' }, { outlineWidth: 0 }]) {
      const after = element({ ...props, element: { ...props.element, ...outline } });
      assert.equal(after.key, before.key, '原图的父 G 不重挂');
      assert.equal(nodes(after, 'Image')[0].props.nodeKey, nodes(before, 'Image')[0].props.nodeKey);
    }
    const copy = element({ ...props, element: { ...props.element, id: 'copy' } });
    assert.notEqual(nodes(copy, 'Image')[0].props.nodeKey, nodes(before, 'Image')[0].props.nodeKey);
    assert.equal(element(props).key, before.key);
  }
});

test('副本挂载首帧直接显示缓存轮廓，改色复用 Path 节点', () => {
  const data = { width: 10, height: 10, path: 'M0 0L10 10Z' };
  let resolves = 0;
  const { useDiyCutoutOutline, DiyCutoutOutline } = load('./cutout-outline.tsx', {
    ...shared,
    './use-canvas-node-readiness': { useCanvasNodeReporter: () => () => {} },
    '@/features/diy/image/cutout-outline': { getCachedDiyCutoutOutline: uri => uri === 'cached' ? data : undefined,
      resolveDiyCutoutOutline: () => { resolves++; return Promise.resolve(data); } },
  });
  assert.equal(useDiyCutoutOutline('cached'), data);
  assert.equal(resolves, 0);
  const props = { uri: 'cached', width: 100, height: 100, outlineWidth: 4, color: '#fff', contentMode: 'contain', asSvgLayer: true };
  const before = DiyCutoutOutline(props), after = DiyCutoutOutline({ ...props, color: '#f00' });
  assert.equal(nodes(before, 'Path')[0].props.d, data.path);
  assert.equal(nodes(before, 'Path')[0].key, nodes(after, 'Path')[0].key);
  assert.equal(nodes(after, 'Path')[0].props.stroke, '#f00');
  assert.equal(before.key, after.key);
  const pending = DiyCutoutOutline({ ...props, opacity: 0 });
  assert.equal(nodes(pending, 'Path')[0].props.opacity, 0, '轮廓已解析仍不得提前显示待切换路径');
  assert.equal(nodes(before, 'Path')[0].props.opacity, 1);
});

test('抠图轮廓换 URI 的首帧不复用旧结果，晚到解析不放行新导出', async () => {
  let state, pendingEffect, previousUri, cleanup;
  const tasks = new Map();
  const { useDiyCutoutOutline } = load('./cutout-outline.tsx', {
    ...shared, react: { useState: () => [state, value => { state = value; }],
      useEffect(effect, [uri]) {
        if (uri !== previousUri) { cleanup?.(); previousUri = uri; pendingEffect = effect; }
      } },
    '@/features/diy/image/cutout-outline': { getCachedDiyCutoutOutline: () => undefined,
      resolveDiyCutoutOutline: uri => new Promise(resolve => tasks.set(uri, resolve)) },
  });
  const flush = () => { cleanup = pendingEffect(); };
  assert.equal(useDiyCutoutOutline('a'), undefined); flush();
  tasks.get('a')({ path: 'path-a' }); await Promise.resolve();
  assert.equal(useDiyCutoutOutline('a').path, 'path-a');
  assert.equal(useDiyCutoutOutline('b'), undefined, 'effect 尚未重置时也不能显示 A'); flush();
  assert.equal(useDiyCutoutOutline('c'), undefined); flush();
  tasks.get('b')({ path: 'late-b' }); await Promise.resolve();
  assert.equal(useDiyCutoutOutline('c'), undefined);
  tasks.get('c')({ path: 'path-c' }); await Promise.resolve();
  assert.equal(useDiyCutoutOutline('c').path, 'path-c');
});

test('共享轮廓在 render 与 effect 之间完成，也会唤醒新实例', () => {
  let effect, cached, state;
  const { useDiyCutoutOutline } = load('./cutout-outline.tsx', {
    ...shared, react: { useState: () => [state, value => { state = value; }], useEffect: callback => { effect = callback; } },
    '@/features/diy/image/cutout-outline': { getCachedDiyCutoutOutline: () => cached,
      resolveDiyCutoutOutline: () => { throw new Error('已缓存不再请求'); } },
  });
  assert.equal(useDiyCutoutOutline('same'), undefined);
  cached = { path: 'finished-between-render-and-effect' };
  effect();
  assert.equal(state.uri, 'same');
  assert.equal(state.outline, cached);
});

test('Android 预览用完整外轮廓几何裁切，复制抠图不再进入主 Alpha Mask；导出/iOS/图片蒙版不变', () => {
  const silhouettePath = 'M0 0L230 0L230 474L0 474Z';
  const cutout = { ...a, type: 'cutout', outlineWidth: 4, outlineColor: '#ff8800' };
  const copy = { ...cutout, id: 'copy', transform: { ...a.transform, x: 22, rotation: 45 } };
  const props = { ...options, innerClip: { ...options.innerClip, silhouettePath },
    backgroundScene: { elements: [cutout, copy] }, overflowPreviewElements: [copy] };
  try {
    platform.OS = 'android';
    const tree = expand(render(props));
    const main = nodes(tree, 'G').find(node => node.props.clipPath?.includes('diy-case-outline'));
    assert.ok(main);
    assert.equal(main.props.mask, undefined);
    assert.equal(nodes(tree, 'ClipPath')[0].props.children.props.d, silhouettePath);
    assert.equal(nodes(tree, 'Mask').length, 1, '只保留互补的越界蒙版');
    assert.equal(nodes(nodes(tree, 'Mask')[0], 'Path')[0].props.d, silhouettePath);
    assert.equal(nodes(nodes(tree, 'Mask')[0], 'Path')[0].props.fill, '#000000');
    assert.deepEqual(nodes(main, 'Image').map(n => n.props.href.uri),
      ['original-a', 'original-a', 'ring', 'original-b']);
    assert.equal(nodes(main, 'Outline').length, 2, '描边仍在各自图片后方，不能统一置顶');
    assert.ok(nodes(main, 'G').some(n => n.props.opacity === 0.4));
    assert.deepEqual(nodes(expand(render({ ...props, ringAboveForeground: true })), 'Image')
      .map(n => n.props.href.uri), ['original-a', 'original-a', 'original-a', 'original-b', 'ring']);
    assert.equal(nodes(expand(render({ ...props, usePreviewAssets: false })), 'Mask').length, 2);
    assert.equal(nodes(expand(render({ ...options })), 'Mask').length, 1, '没有几何轮廓仍使用图片 Alpha');
    platform.OS = 'ios';
    assert.equal(nodes(expand(render(props)), 'Mask').length, 2);
  } finally { platform.OS = 'ios'; }
});

test('Android 几何裁切后仍等待新增抠图图片和描边分别就绪', () => {
  try {
    platform.OS = 'android';
    const h = readinessHarness(true);
    const cutout = { ...a, type: 'cutout', outlineWidth: 4, outlineColor: '#fff' };
    const props = { ...options, showForegroundLayer: false, showRingLayer: false,
      innerClip: { ...options.innerClip, silhouettePath: 'M0 0H230V474H0Z' },
      backgroundScene: { elements: [cutout] } };
    let tree = h.draw(props); h.register(tree);
    for (const key of h.pending.keys()) h.complete(key);
    h.draw(props); assert.equal(h.ready.at(-1), true);
    const copied = { ...props, backgroundScene: { elements: [cutout, { ...cutout, id: 'copy' }] } };
    tree = h.draw(copied); h.register(tree);
    assert.equal(h.ready.at(-1), false);
    const copyKeys = [...h.pending.keys()].filter(key => JSON.parse(key).includes('copy'));
    assert.equal(copyKeys.length, 2);
    h.complete(copyKeys.find(key => JSON.parse(key)[0] === 'image'));
    h.draw(copied); assert.equal(h.ready.at(-1), false);
    h.complete(copyKeys.find(key => JSON.parse(key)[0] === 'outline'));
    h.draw(copied); assert.equal(h.ready.at(-1), true);
  } finally { platform.OS = 'ios'; }
});
