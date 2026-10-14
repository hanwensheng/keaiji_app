import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';
import { loadDiyModule } from './test-utils/diy-modules.mjs';

test('工作区显示取 previewUri，抠图与印刷/3D 截图快照继续使用原图', () => {
  const draft = { draftId: 'draft', product: {}, scenes: {}, assets: [
    { id: 'big', uri: 'file://original', previewUri: 'file://preview' },
    { id: 'small', uri: 'file://small' },
  ] };
  const source = ts.createSourceFile('logic.ts', readFileSync(new URL('./index.logic.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
  const initializers = new Map();
  let cutoutUsesOriginal = false;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ['assetUriMap', 'canvasAssetUriMap'].includes(node.name.getText(source))) {
      initializers.set(node.name.getText(source), node.initializer.getText(source));
    }
    if (ts.isCallExpression(node) && node.expression.getText(source) === 'useSelectedImageCutout') {
      cutoutUsesOriginal = node.arguments[0].properties.some(property => property.getText(source) === 'assetUriMap');
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  const maps = Object.fromEntries([...initializers].map(([key, initializer]) => {
    const code = ts.transpileModule(`result = ${initializer}`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    const context = { draft, useMemo: callback => callback(), result: null };
    runInNewContext(code, context);
    return [key, JSON.parse(JSON.stringify(context.result))];
  }));
  assert.deepEqual(maps.assetUriMap, { big: 'file://original', small: 'file://small' });
  assert.deepEqual(maps.canvasAssetUriMap, { big: 'file://preview', small: 'file://small' });
  const snapshot = loadDiyModule('@/features/diy/export/snapshot').buildExportSnapshot(draft, 'dual');
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot.assetUris)), maps.assetUriMap);
  const page = readFileSync(new URL('./index.tsx', import.meta.url), 'utf8');
  assert.equal(page.split('assetUriMap={canvasAssetUriMap}').length - 1, 3, '总览、精调与图层缩略图用显示素材');
  assert.ok(cutoutUsesOriginal, '抠图继续传原图 map');
  const exported = readFileSync(new URL('./components/workspace-export-canvas.tsx', import.meta.url), 'utf8');
  assert.ok(exported.includes('assetUriMap={exportAssetUriMap}'), '隐藏截图读取原图快照');
});
