import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function load({ getSize, manipulateAsync }) {
  const native = {
    './canvas-variant-files': { prepareDiyCanvasVariantFiles() {}, adoptDiyCanvasVariantFile: uri => uri },
    'react-native': { Image: { getSize } },
    '@/utils/file-system': { IS_WEB: false, deleteFileIfExists() {} },
    'expo-image-manipulator': { manipulateAsync, FlipType: { Horizontal: 'horizontal', Vertical: 'vertical' }, SaveFormat: { PNG: 'png' } },
  };
  function read(name, dependencies) {
    const module = { exports: {} };
    const code = ts.transpileModule(readFileSync(new URL(name, import.meta.url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    runInNewContext(code, { module, exports: module.exports, console, require(name) {
      if (name in dependencies) return dependencies[name];
      throw new Error(name);
    } });
    return module.exports;
  }
  const cache = read('./canvas-variant-cache.ts', native);
  return read('./flipped-image-cache.ts', { ...native, './canvas-variant-cache': cache });
}

test('翻转预览先按长边缩小并保留 PNG，小图不放大，原图 URI 不变', async () => {
  const calls = [];
  const cache = load({ getSize(uri, success) { success(...(uri === 'landscape' ? [6000, 4000] : uri === 'portrait' ? [3000, 6000] : [100, 200])); },
    async manipulateAsync(uri, actions, options) { calls.push(JSON.parse(JSON.stringify({ uri, actions, options }))); return { uri: uri + '-preview' }; } });
  assert.equal(await cache.resolveDiyFlippedImageUri('landscape', true, false), 'landscape-preview');
  await cache.resolveDiyFlippedImageUri('portrait', false, true);
  await cache.resolveDiyFlippedImageUri('small', true, true);
  assert.deepEqual(calls, [
    { uri: 'landscape', actions: [{ resize: { width: 1536 } }, { flip: 'horizontal' }], options: { compress: 1, format: 'png' } },
    { uri: 'portrait', actions: [{ resize: { height: 1536 } }, { flip: 'vertical' }], options: { compress: 1, format: 'png' } },
    { uri: 'small', actions: [{ flip: 'horizontal' }, { flip: 'vertical' }], options: { compress: 1, format: 'png' } },
  ]);
  assert.equal(await cache.resolveDiyFlippedImageUri('landscape', false, false), 'landscape');
  assert.equal(calls.length, 3);
});

test('快速横竖切换共享同变体任务且原生操作串行，失败可重试不阻塞队列', async () => {
  const pending = [];
  let sizeReads = 0;
  const cache = load({ getSize(_uri, success) { sizeReads++; success(4000, 3000); },
    manipulateAsync(uri, actions) { return new Promise((resolve, reject) => pending.push({ uri, actions, resolve, reject })); } });
  const horizontal = cache.resolveDiyFlippedImageUri('a', true, false);
  assert.equal(cache.resolveDiyFlippedImageUri('a', true, false), horizontal);
  const vertical = cache.resolveDiyFlippedImageUri('a', false, true);
  const both = cache.resolveDiyFlippedImageUri('a', true, true);
  const rejected = assert.rejects(vertical, /failed/);
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  await flush();
  assert.equal(pending.length, 1);
  pending[0].resolve({ uri: 'h' }); await horizontal; await flush();
  assert.equal(pending.length, 2);
  pending[1].reject(new Error('failed')); await rejected; await flush();
  assert.equal(pending.length, 3);
  pending[2].resolve({ uri: 'hv' }); await both;
  assert.equal(await cache.resolveDiyFlippedImageUri('a', true, false), 'h');
  const retry = cache.resolveDiyFlippedImageUri('a', false, true);
  await flush();
  pending[3].resolve({ uri: 'v' });
  assert.equal(await retry, 'v');
  assert.equal(sizeReads, 1, '同 URI 不重复读取尺寸');
});

test('读取尺寸失败后不生成错误素材，后续请求可以恢复', async () => {
  let attempts = 0, conversions = 0;
  const cache = load({ getSize(_uri, success, failure) { if (++attempts === 1) failure(new Error('size failed')); else success(300, 400); },
    async manipulateAsync() { conversions++; return { uri: 'ready' }; } });
  await assert.rejects(cache.resolveDiyFlippedImageUri('a', true, false), /size failed/);
  assert.equal(conversions, 0);
  assert.equal(await cache.resolveDiyFlippedImageUri('a', true, false), 'ready');
  assert.equal(attempts, 2);
});
