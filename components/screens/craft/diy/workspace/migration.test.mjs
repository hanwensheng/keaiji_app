import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

// 迁移期对照旧文件；S7 删除旧实现时一并移除，不代替设备 UI/手势验收。
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const parse = (text) => ts.createSourceFile('view.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const oldSource = parse(read('../../diy-editor-workspace.tsx'));
const newSource = parse(read('./index.tsx'));
const logicSource = parse(read('./index.logic.ts'));
const findFunction = (source, name) => source.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === name);

/** JSX 不能用普通 scanner 比较：它会把标签间文本吞成大块。
 * 比较语法树的节点类型/字面量/子节点顺序，忽略注释、引号风格与纯排版空白。 */
function tokens(text) {
  const walk = (node) => {
    if (ts.isJsxText(node) && !node.text.trim()) return null;
    const children = [];
    ts.forEachChild(node, (child) => { const value = walk(child); if (value) children.push(value); });
    return [node.kind, !ts.isSourceFile(node) && typeof node.text === 'string' ? node.text.trim() : null, children];
  };
  return walk(parse(text));
}

function findNodes(node, predicate) {
  const result = [];
  function visit(child) {
    if (predicate(child)) result.push(child);
    ts.forEachChild(child, visit);
  }
  visit(node);
  return result;
}

test('拆分后保存、精调确认、选图与串行导出闭包保持原执行顺序', () => {
  // 图库已明确废弃，不再要求整个主 Hook 与旧版逐字一致；保留高风险事务对照。
  const initializer = (source, name) => findNodes(source, (node) =>
    ts.isVariableDeclaration(node) && node.name.getText(source) === name)[0]?.initializer;
  const exportSource = parse(read('./export/use-diy-export.ts'));
  const saveSource = parse(read('./save/use-workspace-save.ts'));
  const leaveSource = parse(read('./navigation/use-workspace-leave.ts'));
  // H2 保存新增取消/版本门禁，不再与旧闭包逐字比较；save/ 的实际事务测试覆盖执行。
  assert.ok(initializer(saveSource, 'handleSave'));
  // 精调的业务顺序不变；新增 setter 依赖单独保留，不要求依赖列表逐字相同。
  const callbackBody = (source, name) => initializer(source, name).arguments[0].body.getText(source);
  assert.deepEqual(tokens(callbackBody(leaveSource, 'handleConfirmFineEditor')),
    tokens(callbackBody(oldSource, 'handleConfirmFineEditor')
      .replace('fine editor return save failed', '精调返回保存失败')));
  // 离开闭包与历史页还存在此前登录回跳/废弃图库的差异，不做宽泛归一化；
  // navigation/navigation.test.mjs 直接执行现生产 Hook 验证返回/取消/失败分支。
  for (const name of ['runImagePicker',
    'launchPendingImagePicker', 'handleSelectImageSource', 'handleAfterCloseImagePanel']) {
    assert.deepEqual(tokens(initializer(logicSource, name).getText(logicSource)),
      tokens(initializer(oldSource, name).getText(oldSource)), name);
  }
  // H1/H2 截图输入与队列已改造，由 export 队列及生命周期测试执行验证。
  assert.ok(initializer(exportSource, 'captureOrderPrintImages'));
  assert.equal(findNodes(logicSource, (node) => ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)).length, 0);
});

test('总览五项操作保持原登录门禁、场景与选图切换顺序', () => {
  const overview = findNodes(oldSource, (node) => ts.isJsxSelfClosingElement(node) && node.tagName.getText(oldSource) === 'DiyEditorOverview')[0];
  const actions = findNodes(logicSource, (node) => ts.isVariableDeclaration(node) && node.name.getText(logicSource) === 'overviewActions')[0].initializer;
  for (const action of actions.properties) {
    const name = action.name.getText(logicSource);
    const previous = overview.attributes.properties.find((attr) => attr.name?.getText(oldSource) === name);
    // 视图不在加载态调用；草稿判空是迁移到 Hook 后唯一新增的防御。
    const expression = action.initializer.getText(logicSource).replace('if (!draft) return;', '');
    assert.deepEqual(tokens(expression), tokens(previous.initializer.expression.getText(oldSource)), name);
  }
});

test('总览首帧衔接不改变原操作入口，纹理占位独立于可截图画布', () => {
  const current = parse(read('./components/workspace-overview.tsx'));
  const old = parse(read('../../../../diy-editor/diy-editor-overview.tsx'));
  const actions = source => findNodes(source, ts.isJsxAttribute)
    .filter(attr => attr.name.getText(source) === 'onPress').map(attr => attr.initializer.getText(source));
  assert.deepEqual(actions(current), actions(old));
  const canvas = findNodes(current, node => ts.isJsxSelfClosingElement(node) && node.tagName.getText(current) === 'DiyEditorCanvas')[0];
  assert.ok(canvas.attributes.properties.some(attr => attr.name?.getText(current) === 'onRenderReadyChange'));
  assert.equal(findNodes(canvas, node => ts.isJsxSelfClosingElement(node) && node.tagName.getText(current) === 'OverviewDesignPlaceholder').length, 0);
});

test('顶部栏与可视区展开后布局一致，导出画布仍是可视区兄弟节点', () => {
  const oldBody = findFunction(oldSource, 'DiyEditorWorkspace').body;
  const newBody = findFunction(newSource, 'DiyEditorWorkspace').body;
  let oldReturn = oldBody.statements.at(-1).expression.getText(oldSource);
  let newReturn = newBody.statements.at(-1).expression.getText(newSource);
  const headerSource = parse(read('./components/fine-editor-header.tsx'));
  const header = findFunction(headerSource, 'FineEditorHeader').body.statements.at(-1).expression.expression.getText(headerSource);
  const viewportSource = parse(read('./components/fine-editor-viewport.tsx'));
  const viewport = findFunction(viewportSource, 'FineEditorViewport').body.statements.at(-1).expression.expression;
  const headerUse = findNodes(newBody, (node) => ts.isJsxSelfClosingElement(node) && node.tagName.getText(newSource) === 'FineEditorHeader')[0];
  const viewportUse = findNodes(newBody, (node) => ts.isJsxElement(node) && node.openingElement.tagName.getText(newSource) === 'FineEditorViewport')[0];
  const toolbarSource = parse(read('./components/fine-editor-toolbar.tsx'));
  const toolbar = findFunction(toolbarSource, 'FineEditorToolbar').body.statements.at(-1).expression.expression.getText(toolbarSource);
  const toolbarUse = findNodes(newBody, (node) => ts.isJsxSelfClosingElement(node) && node.tagName.getText(newSource) === 'FineEditorToolbar')[0];
  // 文字现可描边，行为另有专项测试；布局对照仅归一化新增的可用性条件。
  newReturn = newReturn.replace(toolbarUse.getText(newSource), toolbar.replace('selectedImageElement || selectedElement?.type === "text"', 'selectedImageElement'));
  // 新增的完成按钮无障碍标识不改变布局。
  newReturn = newReturn.replace(/accessibilityRole="button"\s+accessibilityLabel="完成当前场景编辑"/, '');
  // 只删除明确废弃的图库 UI；有效图片抠图弹窗不在这两个节点中。
  for (const node of findNodes(oldBody, (node) => ts.isJsxSelfClosingElement(node) &&
    ['DiyCutoutPanel', 'DiyCutoutResultSheet'].includes(node.tagName.getText(oldSource)))) {
    oldReturn = oldReturn.replace(node.getText(oldSource), '');
  }
  for (const node of findNodes(oldBody, (node) => ts.isJsxExpression(node) &&
    node.expression && ts.isCallExpression(node.expression) && node.expression.expression.getText(oldSource) === 'renderExportCanvas')) {
    oldReturn = oldReturn.replace(node.getText(oldSource), '<ExportCanvas />');
  }
  for (const node of findNodes(newBody, (node) => ts.isJsxSelfClosingElement(node) && node.tagName.getText(newSource) === 'WorkspaceExportCanvas')) {
    newReturn = newReturn.replace(node.getText(newSource), '<ExportCanvas />');
  }
  // H4 只允许显示素材改用持久预览；原图业务/导出边界由专项回归验证。
  newReturn = newReturn.replaceAll('assetUriMap={canvasAssetUriMap}', 'assetUriMap={assetUriMap}');
  newReturn = newReturn.replace(/<WorkspacePreviewLock[^>]*\/>/g, '');
  newReturn = newReturn.replaceAll('DiyWorkspaceLayersPanel', 'DiyLayersPanel')
    .replace(headerUse.getText(newSource), header)
    .replace(viewportUse.openingElement.getText(newSource), viewport.openingElement.getText(viewportSource))
    .replace(viewportUse.closingElement.getText(newSource), viewport.closingElement.getText(viewportSource));
  // 仅归一化已拆出的事件/值绑定；其行为由 operation.test.mjs 运行验证。
  const oldAttributes = findNodes(oldBody, ts.isJsxAttribute);
  const newAttributes = findNodes(newBody, ts.isJsxAttribute);
  for (const [tag, name] of [
    ['DiyEditorCanvas', 'onDeleteSelected'], ['DiyEditorRuler', 'value'], ['DiyEditorRuler', 'onChange'],
    ['DiyLayersPanel', 'onSelectLayer'], ['DiyLayersPanel', 'onBringLayerToFront'],
    ['DiyLayersPanel', 'onSendLayerToBack'], ['DiyLayersPanel', 'onDeleteLayer'],
  ]) {
    const matches = (attr, source, expected) => attr.name.getText(source) === name && attr.parent.parent.tagName?.getText(source) === expected;
    const oldAttr = oldAttributes.find((attr) => matches(attr, oldSource, tag));
    const newAttr = newAttributes.find((attr) => matches(attr, newSource, tag === 'DiyLayersPanel' ? 'DiyWorkspaceLayersPanel' : tag));
    assert.ok(oldAttr && newAttr, tag + '.' + name);
    oldReturn = oldReturn.replace(oldAttr.getText(oldSource), newAttr.getText(newSource));
  }
  const oldDelete = oldAttributes.find((attr) => attr.name.getText(oldSource) === 'onPress' && attr.getText(oldSource).includes('const currentSelectedElement = selectedElementRef.current'));
  assert.ok(oldDelete);
  oldReturn = oldReturn.replace(oldDelete.getText(oldSource), 'onPress={handleDeleteSelected}');
  // 本轮明确修复：透明度滑块从同级 1 提升到 2，避免后绘制画布遮挡。
  // 只允许滑块宿主这一处层级变化，其余布局继续对照旧版。
  oldReturn = oldReturn.replace(/(top:\s*opacitySliderTop,\s*zIndex:\s*)1/, '$1' + '2');
  assert.deepEqual(tokens(newReturn), tokens(oldReturn));
  assert.equal(findNodes(viewportUse, (node) => ts.isJsxSelfClosingElement(node) && node.tagName.getText(newSource) === 'WorkspaceExportCanvas').length, 0);
  const exportSource = parse(read('./components/workspace-export-canvas.tsx'));
  const oldExport = findNodes(oldBody, (node) => ts.isVariableDeclaration(node) && node.name.getText(oldSource) === 'renderExportCanvas')[0].initializer.body;
  // H1 仅允许素材与模式改读快照；隐藏布局/像素尺寸仍对照旧版。
  const exportBody = findFunction(exportSource, 'WorkspaceExportCanvas').body.getText(exportSource)
    .replace('assetUriMap={exportAssetUriMap}', 'assetUriMap={assetUriMap}')
    .replace('exportCraftMode === "dual"', 'isDualMode');
  const normalized = exportBody
    // 正式 SVG 接线有独立回归；这里继续只对照旧的隐藏画布布局。
    .replace('transparentExportRenderer="svg"', '')
    .replace('key={exportRenderId}', oldExport.getText(oldSource).match(/key=\{[^\n]+/)[0])
    .replace('(exportLayerMode === "composite" && exportPreviewScene !== "background")', 'exportLayerMode === "composite"')
    .replace('onExportRenderReadyChange(exportRenderId, ready);', 'exportCanvasReadyRef.current = ready;');
  assert.deepEqual(tokens(normalized), tokens(oldExport.getText(oldSource)));
  assert.ok(read('../index.tsx').includes("from './workspace'"));
});
