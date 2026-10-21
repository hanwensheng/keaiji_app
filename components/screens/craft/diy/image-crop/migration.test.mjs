import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

// 迁移期源码对照；S7 删除旧页时移除，不代替设备视觉与手势验收。
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const parse = (text) => ts.createSourceFile('page.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const oldSource = parse(read('../../diy-image-crop-screen.tsx'));
const logicSource = parse(read('./index.logic.ts'));
const viewSource = parse(read('./index.tsx'));
const stageSource = parse(read('./components/crop-stage.tsx'));
const findFunction = (source, name) => source.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === name);

/** 忽略缩进与注释，保留语句、字面量和执行顺序。 */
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

/** 用 AST 比较 JSX，避免普通 scanner 将模板字符串尾部当成单个字符串。 */
function viewTree(text) {
  const result = [];
  function visit(node) {
    if (ts.isJsxText(node) && !node.text.trim()) return;
    result.push(node.kind);
    let hasChild = false;
    ts.forEachChild(node, (child) => { hasChild = true; visit(child); });
    if (!hasChild) result.push(ts.isJsxText(node) ? node.text.trim() : node.getText());
  }
  visit(parse('const view = ' + text));
  return result;
}

test('裁剪参数、状态、effects、五个手势和确认写回完整保留执行顺序', () => {
  const oldBody = findFunction(oldSource, 'DiyImageCropScreen').body.statements.slice(0, -1);
  const newBody = findFunction(logicSource, 'useDiyImageCropLogic').body.statements.slice(0, -1);
  const normalize = (node, source) => {
    // 唯一类型搬迁：内联路由参数移入 index.type.ts，运行时泛型擦除。
    const params = findNodes(node, (child) => ts.isCallExpression(child) && child.expression.getText(source) === 'useLocalSearchParams')[0];
    let text = node.getText(source);
    if (params) text = text.replace(params.getText(source), 'useLocalSearchParams()');
    return tokens(text);
  };
  assert.deepEqual(newBody.map((node) => normalize(node, logicSource)), oldBody.map((node) => normalize(node, oldSource)));
  assert.equal(findNodes(logicSource, (node) => ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)).length, 0);
  const oldParams = findNodes(oldSource, (node) => ts.isCallExpression(node) && node.expression.getText(oldSource) === 'useLocalSearchParams')[0].typeArguments[0];
  const typeSource = parse(read('./index.type.ts'));
  const newParams = typeSource.statements.find((node) => ts.isTypeAliasDeclaration(node) && node.name.text === 'DiyImageCropRouteParams').type;
  assert.deepEqual(tokens(newParams.getText(typeSource)), tokens(oldParams.getText(oldSource)));
});

test('预设比例顺序、数值解析和文件名规则未变', () => {
  const preset = (source) => findNodes(source, (node) => ts.isVariableDeclaration(node) && node.name.getText(source) === 'CROP_PRESETS')[0].initializer;
  assert.deepEqual(tokens(preset(logicSource).getText(logicSource)), tokens(preset(oldSource).getText(oldSource)));
  for (const name of ['getNumberParam', 'createCroppedFileName']) {
    assert.deepEqual(tokens(findFunction(logicSource, name).getText(logicSource)), tokens(findFunction(oldSource, name).getText(oldSource)), name);
  }
});

test('裁剪舞台展开后全部布局、遮罩、按钮与事件绑定和旧页一致', () => {
  const oldReturn = findFunction(oldSource, 'DiyImageCropScreen').body.statements.at(-1).expression.getText(oldSource);
  let newReturn = findFunction(viewSource, 'DiyImageCropScreen').body.statements.at(-1).expression.getText(viewSource);
  const stage = findFunction(stageSource, 'CropStage').body.statements.at(-1).expression.getText(stageSource);
  const use = findNodes(viewSource, (node) => ts.isJsxSelfClosingElement(node) && node.tagName.getText(viewSource) === 'CropStage')[0];
  const props = findFunction(stageSource, 'CropStage').parameters[0].name.elements.map((node) => node.name.text);
  assert.deepEqual(use.attributes.properties.map((node) => node.name.text), props);
  for (const prop of use.attributes.properties) assert.equal(prop.initializer.expression.getText(viewSource), prop.name.text);
  newReturn = newReturn.replace(use.getText(viewSource), stage.slice(1, -1));
  assert.deepEqual(viewTree(newReturn), viewTree(oldReturn));
});

test('原路由切新页、保留旧页源文件，数据访问接入新草稿领域与原图片处理', () => {
  assert.ok(read('../../index.ts').includes("export { DiyImageCropScreen } from './diy/image-crop';"));
  assert.ok(findFunction(oldSource, 'DiyImageCropScreen'));
  assert.ok(read('../../../../../app/diy-image-crop.tsx').includes("from '@/components/screens'"));
  const api = parse(read('./index.api.ts'));
  assert.deepEqual(api.statements.map((node) => node.getText(api)), [
    "export { addImageAssetToDraft, loadDiyDraft } from '@/features/diy/draft';",
    "export { SaveFormat, manipulateAsync } from 'expo-image-manipulator';",
    "export { deleteFileIfExists, IS_WEB } from '@/utils/file-system';",
  ]);
});
