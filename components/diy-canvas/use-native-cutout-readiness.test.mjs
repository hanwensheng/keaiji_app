import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';

function load(file, dependencies) {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, { exports, require: name => {
    assert.ok(name in dependencies, name); return dependencies[name];
  } });
  return exports;
}
const rendered = load('./rendered-element.ts', {});
const keys = load('./use-canvas-node-readiness.ts', { react: {} });
function harness() {
  let state = {};
  const results = [];
  const react = { useState: () => [state, update => { state = update(state); }],
    useEffect: fn => fn(), useCallback: fn => fn };
  const registry = load('./use-canvas-node-readiness.ts', { react });
  const { useNativeCutoutReadiness: runReadiness } = load('./use-native-cutout-readiness.ts', {
    './rendered-element': rendered, './use-canvas-node-readiness': registry, react,
  });
  let callback;
  return { results, render(options = {}) { callback = runReadiness({
    backgroundElements: [], foregroundElements: [], assetUriMap: {},
    showBackgroundLayer: true, showForegroundLayer: true,
    onRenderReadyChange: ready => results.push(ready), ...options,
  }); return callback; }, complete(key) { const instance = {}; callback(key, instance, false); callback(key, instance, true); } };
}
const cutout = { id: 'a', scene: 'background', assetId: 'asset', type: 'cutout', visible: true,
  outlineWidth: 4, outlineColor: '#fff', transform: { width: 100, height: 100 } };

test('同 URI 副本的 RN 图片和描边逐个完成，旧素材回调不能解锁新节点', () => {
  const h = harness();
  const copy = { ...cutout, id: 'copy' };
  let options = { backgroundElements: [cutout, copy], assetUriMap: { asset: 'original' } };
  const report = h.render(options);
  assert.equal(h.results.at(-1), false);
  h.complete(keys.getCanvasImageNodeKey(cutout, 'original'));
  h.complete(keys.getCanvasOutlineNodeKey(cutout, 'original'));
  h.render(options); assert.equal(h.results.at(-1), false);
  h.complete(keys.getCanvasImageNodeKey(copy, 'original'));
  h.render(options); assert.equal(h.results.at(-1), false);
  h.complete(keys.getCanvasOutlineNodeKey(copy, 'original'));
  h.render(options); assert.equal(h.results.at(-1), true);
  options = { ...options, assetUriMap: { asset: 'new' } };
  h.render(options); assert.equal(h.results.at(-1), false);
  report(keys.getCanvasImageNodeKey(copy, 'original'), {}, true);
  h.render(options); assert.equal(h.results.at(-1), false);
  for (const element of options.backgroundElements) {
    h.complete(keys.getCanvasImageNodeKey(element, 'new'));
    h.complete(keys.getCanvasOutlineNodeKey(element, 'new'));
  }
  h.render(options); assert.equal(h.results.at(-1), true);
});

test('隐藏场景/图层不阻塞；普通图片、贴纸与磁环仍要 onLoad，文字无需图片', () => {
  const h = harness();
  const image = { ...cutout, type: 'image' };
  const sticker = { ...cutout, id: 'sticker', type: 'sticker', imageUri: 'sticker' };
  const options = { backgroundElements: [image, sticker, { ...cutout, visible: false }],
    foregroundElements: [cutout], assetUriMap: { asset: 'uri' }, showForegroundLayer: false,
    showRingLayer: true, caseRingSource: { uri: 'ring' } };
  h.render(options); assert.equal(h.results.at(-1), false);
  h.complete(keys.getCanvasImageNodeKey(image, 'uri'));
  h.complete(keys.getCanvasImageNodeKey(sticker, 'sticker'));
  h.render(options); assert.equal(h.results.at(-1), false);
  h.complete(JSON.stringify(['ring', false, { uri: 'ring' }]));
  h.render(options); assert.equal(h.results.at(-1), true);
  h.render({ backgroundElements: [{ ...cutout, type: 'text' }] });
  assert.equal(h.results.at(-1), true);
});

test('开启 Alpha 描边预览后须等新描边，缺失源图片不能截图', () => {
  const h = harness();
  const element = { ...cutout, outlineWidth: 0 };
  const options = { backgroundElements: [element], assetUriMap: { asset: 'uri' } };
  h.render(options); h.complete(keys.getCanvasImageNodeKey(element, 'uri'));
  h.render(options); assert.equal(h.results.at(-1), true);
  const next = { ...options, outlinePreview: { elementId: 'a', outlineWidth: 4, outlineColor: '#fff' } };
  h.render(next); assert.equal(h.results.at(-1), false);
  h.complete(keys.getCanvasOutlineNodeKey(cutout, 'uri'));
  h.render(next); assert.equal(h.results.at(-1), true);
  h.render({ ...options, assetUriMap: {} }); assert.equal(h.results.at(-1), false);
});
