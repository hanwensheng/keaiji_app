import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const parse = (text) => ts.createSourceFile('source.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function find(node, predicate) {
  if (predicate(node)) return node;
  return ts.forEachChild(node, (child) => find(child, predicate));
}
function loadTs(path, dependencies = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, { module, exports: module.exports, require: (name) => {
    if (name in dependencies) return dependencies[name];
    throw new Error('未提供依赖：' + name);
  } });
  return module.exports;
}
const { getDiyRenderedElement } = loadTs('../../../../diy-canvas/rendered-element.ts');
const textLayout = loadTs('../../../../../features/diy/document/text-layout.ts', {
  './constants': loadTs('../../../../../features/diy/document/constants.ts'),
});
const { getDiyCanvasHitElements } = loadTs('../../../../../features/diy/document/queries.ts', {
  './constants': loadTs('../../../../../features/diy/document/constants.ts'),
  './text-layout': textLayout,
});

test('图片/文字命中顺序跟随绘制顺序，隐藏和非活动场景不接收点击', () => {
  // 执行画布中的实际派生表达式，不复制修复公式到测试。
  const source = parse(read('../../../../diy-canvas/canvas-interaction-layer.tsx'));
  const declaration = (name) => find(source, (node) => ts.isVariableDeclaration(node) && node.name.getText(source) === name);
  const evaluate = (name, context) => runInNewContext(declaration(name).initializer.getText(source), context);
  const image = { id: 'image', type: 'image', visible: true, scene: 'background' };
  const text = { id: 'text', type: 'text', visible: true, scene: 'background' };
  const context = { useMemo: (callback) => callback(), getDiyCanvasHitElements, showBackgroundLayer: true, showForegroundLayer: true,
    interactiveSceneKey: 'background', foregroundElements: [{ ...text, id: 'other', scene: 'foreground' }] };
  for (const order of [[image, text], [text, image]]) {
    const hitTargetElements = evaluate('hitTargetElements', { ...context, backgroundElements: [...order, { ...image, id: 'hidden', visible: false }] });
    assert.deepEqual(Array.from(hitTargetElements, (element) => element.id), order.map((element) => element.id));
    for (const selectedElementForOverlay of order) {
      assert.equal(evaluate('selectionHitZIndex', { hitTargetElements, selectedElementForOverlay }), order.indexOf(selectedElementForOverlay) + 1);
    }
  }
  assert.equal(evaluate('hitTargetElements', { ...context, backgroundElements: [image], interactiveSceneKey: undefined }).length, 0);
});

test('选中浮层与混合命中目标同级，使用元素顺序而非固定最高层', () => {
  const source = parse(read('../../../../diy-canvas/canvas-interaction-layer.tsx'));
  const overlay = find(source, (node) => ts.isJsxSelfClosingElement(node) && node.tagName.getText(source) === 'DiyEditorSelectionOverlay');
  let overlayHost = overlay.parent;
  while (overlayHost && !ts.isJsxElement(overlayHost)) overlayHost = overlayHost.parent;
  const hitHost = overlayHost;
  assert.ok(ts.isJsxElement(overlayHost) && ts.isJsxElement(hitHost));
  assert.ok(hitHost.getText(source).includes('hitTargetElements.map((element, index)'));
  assert.ok(overlay.getText(source).includes('bodyZIndex={selectionHitZIndex}'));
  assert.ok(!overlayHost.openingElement.getText(source).includes('10000'));
  const target = find(hitHost, (node) => ts.isJsxSelfClosingElement(node) && node.tagName.getText(source) === 'Pressable');
  assert.ok(target.getText(source).includes('zIndex: index + 1'));
  // 锁住旧 Android 首次点选防护，不把层级修复误当成可以删除它的理由。
  assert.ok(target.getText(source).includes('key={element.id}'));
  assert.ok(target.getText(source).includes('collapsable={false}'));
  assert.ok(target.getText(source).includes("onPressIn={Platform.OS === 'android' ? () => onPressElement(element) : undefined}"));
  const hitDeclaration = find(source, (node) => ts.isVariableDeclaration(node) && node.name.getText(source) === 'hitTargetElements');
  assert.ok(!hitDeclaration.initializer.getText(source).includes('selectedElement'), '选中/失焦不能过滤并卸载命中目标');
  assert.ok(target.getText(source).includes("pointerEvents={disabled ? 'none' : 'auto'}"));
});

test('字体只在草稿或字体集合改变时恢复，过期异步结果不刷新', async () => {
  const module = { exports: {} };
  let previousDeps, cleanup, refreshCount = 0;
  const pending = [];
  const code = ts.transpileModule(read('./text/use-workspace-fonts.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, { module, exports: module.exports, require: (name) => {
    if (name === 'react') return {
      useState: () => [0, () => { refreshCount += 1; }],
      useEffect: (effect, deps) => {
        if (previousDeps && deps.every((value, index) => Object.is(value, previousDeps[index]))) return;
        cleanup?.(); previousDeps = deps; cleanup = effect();
      },
    };
    if (name === '../index.api') return { restoreCachedDiyFont: (family) => new Promise((resolve) => pending.push({ family, resolve })) };
    if (name === '@/api/debug-log') return { debugLog() {} };
    throw new Error('未提供依赖：' + name);
  } });
  const render = (draftId, elements) => module.exports.useWorkspaceFonts({ draftId, scenes: { background: { elements } } });
  const text = { type: 'text', fontFamily: 'FontA' };
  render('first', [text]);
  render('first', [{ ...text, color: '#fff', transform: { x: 200 } }, { ...text }]);
  assert.equal(pending.length, 1, '移动/颜色/重复字体不重复恢复');
  render('first', [text, { ...text, fontFamily: 'FontB' }]);
  assert.deepEqual(pending.map((item) => item.family), ['FontA', 'FontA', 'FontB']);
  pending[0].resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(refreshCount, 0, '旧集合完成不能刷新');
  pending[1].resolve(); pending[2].resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(refreshCount, 1);
  render('second', [text]);
  assert.equal(pending.length, 4, '换草稿重新恢复');
  render('second', []);
  pending[3].resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(refreshCount, 1, '删除全部字体后忽略旧结果');
});

test('两图交替选中和拖动不准备翻转素材，实际翻转才改变请求', () => {
  const source = parse(read('../../../../diy-canvas/use-canvas-resources.ts'));
  const declaration = (name) => find(source, (node) => ts.isVariableDeclaration(node) && node.name.getText(source) === name);
  const evaluate = (name, context) => {
    const code = ts.transpileModule('result = ' + declaration(name).initializer.getText(source), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    const sandbox = { ...context };
    runInNewContext(code, sandbox);
    return sandbox.result;
  };
  const images = ['a', 'b'].map((id) => ({ id, assetId: id, type: 'image', visible: true, transform: { x: 0, flipX: false, flipY: false } }));
  const context = { useMemo: (callback) => callback(), getDiyRenderedElement, showCaseOverlay: true, transparentBackground: false, activeTransformOverride: undefined,
    assetUriMap: { a: 'file:///a.png', b: 'file:///b.png' }, backgroundElements: images, foregroundElements: [],
    getDiyFlippedImageVariantKey: (uri, x, y) => `${uri}:${x}:${y}` };
  const state = (id, transform) => evaluate('flipVariantState', { ...context,
    selectedElementForOverlay: { ...images.find((image) => image.id === id), transform },
    activeTransformOverride: { elementId: id, transform } });
  for (const id of ['a', 'b', 'a']) {
    for (let x = 1; x < 10; x++) {
      const value = state(id, { x, scale: x, rotation: x * 10 });
      assert.equal(value.requests.length, 0);
      assert.equal(value.requiredKeys.length, 0);
    }
  }
  const first = state('a', { x: 10, flipX: true });
  assert.equal(first.requests.length, 1);
  assert.equal(first.requests[0].uri, context.assetUriMap.a);
  assert.equal(first.requests[0].flipX, true);
  assert.equal(first.requests[0].flipY, false);
  assert.equal(first.requiredKeys[0], first.requests[0].key);
  assert.equal(JSON.stringify(state('a', { x: 100, rotation: 90, flipX: true })), JSON.stringify(first));
  assert.equal(state('b', { flipY: true }).requests[0].flipY, true);
  assert.equal(state('a', { flipX: true, flipY: true }).requests[0].flipY, true);
  assert.equal(evaluate('flipVariantState', { ...context, transparentBackground: true }).requests.length, 0);
});

test('翻转准备忽略过期结果，相同请求不改状态，移除来源清理旧映射', async () => {
  const source = parse(read('../../../../diy-canvas/use-canvas-resources.ts'));
  const effect = find(source, (node) => ts.isCallExpression(node) && node.expression.getText(source) === 'useEffect' &&
    node.arguments[1]?.getText(source) === '[flipVariantRequestKey]');
  assert.ok(effect);
  const code = ts.transpileModule(effect.getText(source), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  let previousDeps, cleanup, current = {}, writes = 0;
  const pending = [];
  const render = (requests) => runInNewContext(code, {
    flipVariantRequestKey: JSON.stringify(requests), Platform: { OS: 'ios' }, debugLog() {},
    useEffect: (callback, deps) => {
      if (previousDeps && deps.every((value, index) => Object.is(value, previousDeps[index]))) return;
      cleanup?.(); previousDeps = deps; cleanup = callback();
    },
    resolveDiyFlippedImageUri: (uri) => new Promise((resolve) => pending.push({ uri, resolve })),
    setFlippedAssetUriMap: (update) => { const next = update(current); if (next !== current) writes++; current = next; },
  });
  const a = { key: 'a-h', uri: 'a', flipX: true, flipY: false };
  const b = { key: 'b-v', uri: 'b', flipX: false, flipY: true };
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  render([]); render([]);
  assert.equal(pending.length, 0);
  render([a]); render([{ ...a }]);
  assert.equal(pending.length, 1, '内容相同不重新启动');
  render([b]);
  pending[0].resolve('a-flipped'); await flush();
  assert.equal(writes, 0, '过期结果不写入');
  pending[1].resolve('b-flipped'); await flush();
  assert.equal(current['b-v'], 'b-flipped');
  render([{ ...b }]); await flush();
  assert.equal(pending.length, 2);
  assert.equal(writes, 1, '相同请求不触发额外状态更新');
  render([]); render([b]);
  pending[2].resolve('b-flipped'); await flush();
  assert.equal(writes, 3, '空来源释放映射，再加入时读取当前缓存结果');
  render([a]); pending[3].resolve('a-flipped'); await flush();
  assert.equal(current['a-h'], 'a-flipped');
  assert.equal(current['b-v'], undefined, '不保留已离开当前来源集合的临时 URI');
});

test('新工作区不接图库编排，保留选中图片接口抠图', () => {
  const view = read('./index.tsx');
  const logic = read('./index.logic.ts');
  for (const retired of ['DiyCutoutPanel', 'DiyCutoutResultSheet', 'cutoutLibraryAssets', 'pendingCutoutAsset', 'addCutoutFromPicker']) {
    assert.ok(!view.includes(retired) && !logic.includes(retired), retired);
  }
  assert.ok(logic.includes('useSelectedImageCutout'));
  assert.ok(view.includes('SelectedImageCutoutDialog'));
});

test('翻转和样式变化只刷新对应 SVG 图层，根节点不重新挂载', () => {
  const source = parse(read('../../../../diy-canvas/canvas-svg-layers.tsx'));
  const svg = find(source, (node) => ts.isJsxOpeningElement(node) && node.tagName.getText(source) === 'Svg');
  assert.ok(svg);
  assert.ok(!svg.attributes.properties.some((attribute) => attribute.name?.getText(source) === 'key'));
  const elementSource = parse(read('../../../../diy-canvas/canvas-svg-element.tsx'));
  const key = find(elementSource, (node) => ts.isVariableDeclaration(node) && node.name.getText(elementSource) === 'layerRevisionKey');
  const evaluate = (element) => runInNewContext(key.initializer.getText(elementSource), { element, keyPrefix: 'main' });
  const a = { id: 'a', type: 'image', transform: { x: 1, flipX: false, flipY: false } };
  const b = { ...a, id: 'b' };
  const before = evaluate(b);
  assert.notEqual(evaluate(a), evaluate({ ...a, transform: { ...a.transform, flipX: true } }));
  assert.equal(evaluate(b), before);
  assert.equal(evaluate(a), evaluate({ ...a, transform: { ...a.transform, x: 200, rotation: 45 } }));
  assert.equal(evaluate(a), evaluate({ ...a, outlineWidth: 4 }), '图片描边不重挂原图');
});

for (const file of ['./index.logic.ts', '../../diy-editor-workspace.tsx']) {
  test(file + ' 文字失焦仍保留字体/样式/复制/置顶四项', () => {
    const source = parse(read(file));
    const declaration = find(source, node => ts.isVariableDeclaration(node) && node.name.getText(source) === 'fineEditorTopBarActions');
    const noop = () => {};
    const context = {
      useMemo: factory => factory(), activeFineEditorTool: 'text',
      selectedTextElement: undefined, selectedImageElement: undefined,
      textEditor: { openFont: noop, openColor: noop },
      duplicateSelectedElement: noop, flipSelectedElement: noop,
      handleOpenImageOutline: noop, moveSelectedLayerToEdge: noop,
      FINE_EDITOR_DUPLICATE_ICON: 'copy', rulerMode: 'scale',
    };
    const actions = runInNewContext(declaration.initializer.getText(source), context);
    assert.deepEqual(Array.from(actions, item => item.label), ['字体', '样式', '复制', '置顶']);
    const toolbar = parse(read(file === './index.logic.ts' ? './components/fine-editor-toolbar.tsx' : file));
    const button = find(toolbar, node => ts.isJsxAttribute(node) && node.name.getText(toolbar) === 'disabled' &&
      node.parent.parent.getText(toolbar).includes('key={item.key}'));
    assert.ok(button?.initializer && ts.isJsxExpression(button.initializer));
    assert.equal(runInNewContext(button.initializer.expression.getText(toolbar), {
      selectedElement: undefined, fineEditorConfirming: false,
    }), true, '失焦后四项操作禁用');
  });
}

test('参考透明度只在精调画布生效，总览和过渡占位保持完整背景', () => {
  const draft = { activeScene: 'foreground', scenes: { foreground: { backgroundOpacity: 0.2 } } };
  const evaluateOpacity = (file, name, context) => {
    const source = parse(read(file));
    const canvas = find(source, node => ts.isJsxSelfClosingElement(node) && node.tagName.getText(source) === name);
    const attr = canvas.attributes.properties.find(prop => prop.name?.getText(source) === 'backgroundLayerOpacity');
    return runInNewContext(attr.initializer.expression.getText(source), context);
  };
  assert.equal(evaluateOpacity('./components/workspace-overview.tsx', 'DiyEditorCanvas', {
    draft, mode: 'dual', activeScene: 'foreground',
  }), 1);
  assert.equal(evaluateOpacity('./index.tsx', 'DiyEditorCanvas', {
    draft, isDualMode: true, activeScene: 'foreground',
  }), 0.2);
  const placeholder = parse(read('./components/overview-design-placeholder.tsx'));
  const background = find(placeholder, node => ts.isCallExpression(node) && node.expression.getText(placeholder) === 'template' &&
    node.arguments[0]?.getText(placeholder) === "'background'");
  assert.ok(background);
  // 占位背景节点不能再次套用精调的参考透明度。
  assert.ok(!read('./components/overview-design-placeholder.tsx').includes('backgroundOpacity'));
});
