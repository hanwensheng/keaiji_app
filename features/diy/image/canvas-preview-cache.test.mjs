import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
function load({ size, manipulate, platform = 'android' }) {
  const dependencies = {
    './canvas-variant-files': { prepareDiyCanvasVariantFiles() {}, adoptDiyCanvasVariantFile: uri => uri },
    'react-native': { Platform: { OS: platform }, Image: { getSize: (uri, ok, fail) => { try { ok(...size(uri)); } catch (e) { fail(e); } } } },
    'expo-image-manipulator': { manipulateAsync: manipulate, SaveFormat: { PNG: 'png' } },
    '@/utils/file-system': { IS_WEB: false, deleteFileIfExists() {} },
  };
  function read(path) {
    const module = { exports: {} };
    const code = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    runInNewContext(code, { module, exports: module.exports, console, require(name) {
      if (name in dependencies) return dependencies[name];
      throw new Error(name);
    } });
    return module.exports;
  }
  dependencies['./canvas-variant-cache'] = read('./canvas-variant-cache.ts');
  return read('./canvas-preview-cache.ts');
}
test('普通图与透明抠图按长边 1536 等比 PNG 预览，小图不放大且原图不变', async () => {
  const calls = [], reads = [];
  const api = load({ size: (uri) => { reads.push(uri); return uri === 'small' ? [300, 200] : uri === 'wide' ? [3000, 2000] : [2000, 4000]; },
    manipulate: async (uri, actions, options) => { calls.push({ uri, actions: JSON.parse(JSON.stringify(actions)), options: { ...options } }); return { uri: uri + '-preview' }; } });
  assert.equal(await api.resolveDiyCanvasPreviewUri('wide'), 'wide-preview');
  assert.equal(await api.resolveDiyCanvasPreviewUri('alpha'), 'alpha-preview');
  assert.equal(await api.resolveDiyCanvasPreviewUri('small'), 'small');
  assert.deepEqual(calls.map((call) => call.actions), [[{ resize: { width: 1536 } }], [{ resize: { height: 1536 } }]]);
  assert.ok(calls.every((call) => call.options.format === 'png' && call.options.compress === 1));
  assert.deepEqual(calls.map((call) => call.uri), ['wide', 'alpha']);
  assert.deepEqual(reads, ['wide', 'wide-preview', 'alpha', 'alpha-preview', 'small']);
  assert.equal(api.getResolvedDiyCanvasPreviewUri('wide'), 'wide-preview');
  assert.equal(api.getResolvedDiyCanvasPreviewUri('small'), 'small');
  assert.equal(api.getResolvedDiyCanvasPreviewUri('new'), undefined);
});
test('iOS 画布也使用受控预览图，避免超大原图阻塞 SVG 纹理', async () => {
  let manipulated = false;
  const api = load({ platform: 'ios', size: () => [4000, 3000], manipulate: async () => { manipulated = true; return { uri: 'unexpected' }; } });
  assert.equal(await api.resolveDiyCanvasPreviewUri('original'), 'unexpected');
  assert.equal(manipulated, true);
});
test('同源请求共享 Promise，原生处理串行；失败可重试且不阻断后续素材', async () => {
  let active = 0, peak = 0, fail = true;
  const api = load({ size: () => [4000, 2000], manipulate: async (uri) => {
    active++; peak = Math.max(peak, active); await new Promise((resolve) => setTimeout(resolve, 5)); active--;
    if (uri === 'a' && fail) { fail = false; throw new Error('failed'); } return { uri: uri + '-preview' };
  } });
  const first = api.resolveDiyCanvasPreviewUri('a');
  assert.equal(api.resolveDiyCanvasPreviewUri('a'), first);
  const second = api.resolveDiyCanvasPreviewUri('b');
  await assert.rejects(first); assert.equal(await second, 'b-preview');
  assert.equal(await api.resolveDiyCanvasPreviewUri('a'), 'a-preview'); assert.equal(peak, 1);
});
