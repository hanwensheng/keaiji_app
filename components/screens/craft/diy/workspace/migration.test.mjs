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

/** 忽略缩进和注释，保留字符串、数字、操作符与执行顺序。 */
function tokens(text) {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, text);
  const result = [];
  while (scanner.scan() !== ts.SyntaxKind.EndOfFileToken) result.push(scanner.getTokenText());
  return result;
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

test('工作区状态、Hook 顺序、事件与导出队列原样迁入逻辑层', () => {
  const oldBody = findFunction(oldSource, 'DiyEditorWorkspace').body.statements;
  const newBody = findFunction(logicSource, 'useDiyWorkspaceLogic').body.statements;
  const split = oldBody.findIndex((node) => ts.isIfStatement(node) && node.expression.getText(oldSource) === 'isLoading');
  assert.ok(split > 0);
  assert.deepEqual(
    newBody.slice(0, split).map((node) => tokens(node.getText(logicSource))),
    oldBody.slice(0, split).map((node) => tokens(node.getText(oldSource))),
  );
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

test('总览视图迁移仅变更依赖路径与类型位置', () => {
  const normalize = (text) => {
    const source = parse(text);
    return tokens(source.statements
      .filter((node) => !ts.isImportDeclaration(node) && !ts.isTypeAliasDeclaration(node))
      .map((node) => node.getText(source)).join('\n')
      .replaceAll('../../assets/', '@/assets/'));
  };
  assert.deepEqual(normalize(read('./components/workspace-overview.tsx')), normalize(read('../../../../diy-editor/diy-editor-overview.tsx')));
});

test('顶部栏与可视区展开后布局一致，导出画布仍是可视区兄弟节点', () => {
  const oldBody = findFunction(oldSource, 'DiyEditorWorkspace').body;
  const newBody = findFunction(newSource, 'DiyEditorWorkspace').body;
  const oldReturn = oldBody.statements.at(-1).expression.getText(oldSource);
  let newReturn = newBody.statements.at(-1).expression.getText(newSource);
  const headerSource = parse(read('./components/fine-editor-header.tsx'));
  const header = findFunction(headerSource, 'FineEditorHeader').body.statements.at(-1).expression.expression.getText(headerSource);
  const viewportSource = parse(read('./components/fine-editor-viewport.tsx'));
  const viewport = findFunction(viewportSource, 'FineEditorViewport').body.statements.at(-1).expression.expression;
  const headerUse = findNodes(newBody, (node) => ts.isJsxSelfClosingElement(node) && node.tagName.getText(newSource) === 'FineEditorHeader')[0];
  const viewportUse = findNodes(newBody, (node) => ts.isJsxElement(node) && node.openingElement.tagName.getText(newSource) === 'FineEditorViewport')[0];
  newReturn = newReturn.replaceAll('DiyWorkspaceLayersPanel', 'DiyLayersPanel')
    .replace(headerUse.getText(newSource), header)
    .replace(viewportUse.openingElement.getText(newSource), viewport.openingElement.getText(viewportSource))
    .replace(viewportUse.closingElement.getText(newSource), viewport.closingElement.getText(viewportSource));
  assert.deepEqual(tokens(newReturn), tokens(oldReturn));
  assert.equal(findNodes(viewportUse, (node) => ts.isCallExpression(node) && node.expression.getText(newSource) === 'renderExportCanvas').length, 0);
  const exportDeclaration = (body, source) => findNodes(body, (node) => ts.isVariableDeclaration(node) && node.name.getText(source) === 'renderExportCanvas')[0].initializer.getText(source);
  assert.deepEqual(tokens(exportDeclaration(newBody, newSource)), tokens(exportDeclaration(oldBody, oldSource)));
  assert.ok(read('../index.tsx').includes("from './workspace'"));
});
