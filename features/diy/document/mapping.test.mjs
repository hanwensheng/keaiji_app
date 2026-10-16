import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function load(path, dependencies = {}) {
  const module = { exports: {} };
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code, { module, exports: module.exports, require(name) {
    if (name in dependencies) return dependencies[name];
    throw new Error(`未提供依赖：${name}`);
  }});
  return module.exports;
}

const constants = load('./constants.ts');
const queries = load('./queries.ts', { './constants': constants, './text-layout': load('./text-layout.ts', { './constants': constants }) });
const mapping = load('./mapping.ts');

test('DiyStoredDraft 与 DiyDocument 映射完整保留输出、工厂和待确认字段', () => {
  const draft = mapping.fromDiyDocument(queries.createEmptyDraft({ draftId: 'mapping-test', modelName: '测试机型', craftMode: 'dual' }));
  draft.renderedPreviewUri = 'file://preview';
  draft.printImg1Uri = 'file://print-1';
  draft.printImg2RemoteUri = 'https://example/print-2';
  draft.factoryCompositeStatus = 'ready';
  draft.factoryCompositeImg1Uri = 'file://factory-1';
  draft.pendingCutoutAssetId = 'asset-pending';
  draft.pendingCutoutSceneKey = 'foreground';

  const document = mapping.toDiyDocument(draft);
  assert.equal(document.exports.renderedPreviewUri, 'file://preview');
  assert.equal(document.exports.printImg2RemoteUri, 'https://example/print-2');
  assert.equal(document.exports.factoryCompositeImg1Uri, 'file://factory-1');
  assert.equal(document.pendingCutoutAssetId, 'asset-pending');
  assert.equal(document.printImg1Uri, undefined);

  document.exports.printImg1Uri = 'file://new-print';
  assert.equal(draft.printImg1Uri, 'file://print-1');

  const restored = mapping.fromDiyDocument(document);
  assert.equal(restored.printImg1Uri, 'file://new-print');
  assert.equal(restored.factoryCompositeStatus, 'ready');
  assert.equal(restored.pendingCutoutSceneKey, 'foreground');
  assert.deepEqual(JSON.parse(JSON.stringify(restored)), JSON.parse(JSON.stringify({
    ...draft, printImg1Uri: 'file://new-print',
  })));
});

test('每一个导出契约字段都进入 exports，并可完整往返且不共享场景引用', () => {
  const source = ts.createSourceFile('types.ts', readFileSync(new URL('./types.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
  const definition = source.statements.find(node => ts.isTypeAliasDeclaration(node) && node.name.text === 'DiyExportResult');
  const keys = definition.type.members.map(member => member.name.text);
  const stored = mapping.fromDiyDocument(queries.createEmptyDraft({ draftId: 'all-fields', modelName: '测试', craftMode: 'single' }));
  for (const key of keys) stored[key] = key.endsWith('Status') ? 'ready' : '测试-' + key;
  const document = mapping.toDiyDocument(stored);
  for (const key of keys) {
    assert.equal(document.exports[key], stored[key], key);
    assert.equal(Object.hasOwn(document, key), false, key + ' 不得残留顶层');
  }
  const restored = mapping.fromDiyDocument(document);
  assert.deepEqual(JSON.parse(JSON.stringify(restored)), JSON.parse(JSON.stringify(stored)));
  assert.notEqual(document.scenes, stored.scenes);
  assert.notEqual(restored.scenes, document.scenes);
  assert.equal(Object.hasOwn(restored, 'exports'), false);
});

test('清空嵌套导出字段后映射保持显式 undefined，不残留旧成图', () => {
  const draft = queries.createEmptyDraft({ draftId: 'mapping-patch', modelName: '测试机型', craftMode: 'single' });
  draft.exports.printImg1Uri = 'file://before';
  const stored = mapping.fromDiyDocument(draft);
  draft.exports.printImg1Uri = undefined;
  Object.assign(stored, mapping.fromDiyDocument(draft));
  assert.equal(stored.printImg1Uri, undefined);
  assert.ok(Object.hasOwn(stored, 'printImg1Uri'));
  assert.equal(mapping.toDiyDocument(stored).exports.printImg1Uri, undefined);
});
