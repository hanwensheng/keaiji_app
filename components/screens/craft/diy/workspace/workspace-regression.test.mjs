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

test('图片/文字命中顺序跟随绘制顺序，隐藏和非活动场景不接收点击', () => {
  // 执行画布中的实际派生表达式，不复制修复公式到测试。
  const source = parse(read('../../../../diy-editor/diy-editor-canvas.tsx'));
  const declaration = (name) => find(source, (node) => ts.isVariableDeclaration(node) && node.name.getText(source) === name);
  const evaluate = (name, context) => runInNewContext(declaration(name).initializer.getText(source), context);
  const image = { id: 'image', type: 'image', visible: true, scene: 'background' };
  const text = { id: 'text', type: 'text', visible: true, scene: 'background' };
  const context = { useMemo: (callback) => callback(), showBackgroundLayer: true, showForegroundLayer: true,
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
  const source = parse(read('../../../../diy-editor/diy-editor-canvas.tsx'));
  const overlay = find(source, (node) => ts.isJsxSelfClosingElement(node) && node.tagName.getText(source) === 'DiyEditorSelectionOverlay');
  const overlayHost = overlay.parent;
  let hitHost = overlayHost.parent;
  while (hitHost && !ts.isJsxElement(hitHost)) hitHost = hitHost.parent;
  assert.ok(ts.isJsxElement(overlayHost) && ts.isJsxElement(hitHost));
  assert.ok(hitHost.getText(source).includes('hitTargetElements.map((element, index)'));
  assert.ok(overlayHost.openingElement.getText(source).includes('zIndex: selectionHitZIndex'));
  assert.ok(!overlayHost.openingElement.getText(source).includes('10000'));
  const target = find(hitHost, (node) => ts.isJsxSelfClosingElement(node) && node.tagName.getText(source) === 'Pressable');
  assert.ok(target.getText(source).includes('zIndex: index + 1'));
  // 锁住旧 Android 首次点选防护，不把层级修复误当成可以删除它的理由。
  assert.ok(target.getText(source).includes('key={element.id}'));
  assert.ok(target.getText(source).includes('collapsable={false}'));
  assert.ok(target.getText(source).includes("onPressIn={Platform.OS === 'android' ? () => onPressElement(element) : undefined}"));
  const hitDeclaration = find(source, (node) => ts.isVariableDeclaration(node) && node.name.getText(source) === 'hitTargetElements');
  assert.ok(!hitDeclaration.initializer.getText(source).includes('selectedElement'), '选中/失焦不能过滤并卸载命中目标');
  assert.ok(target.getText(source).includes('isSelected ? "none" : "auto"') ||
    target.getText(source).includes("isSelected ? 'none' : 'auto'"));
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

test('新工作区不接图库编排，保留选中图片接口抠图', () => {
  const view = read('./index.tsx');
  const logic = read('./index.logic.ts');
  for (const retired of ['DiyCutoutPanel', 'DiyCutoutResultSheet', 'cutoutLibraryAssets', 'pendingCutoutAsset', 'addCutoutFromPicker']) {
    assert.ok(!view.includes(retired) && !logic.includes(retired), retired);
  }
  assert.ok(logic.includes('useSelectedImageCutout'));
  assert.ok(view.includes('SelectedImageCutoutDialog'));
});
