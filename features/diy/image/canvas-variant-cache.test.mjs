import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const flush = () => new Promise(resolve => setImmediate(resolve));
function load({ getSize = (_uri, success) => success(4000, 3000), manipulateAsync, web = false, deletionFails = false } = {}) {
  const deleted = [], calls = [];
  const dependencies = {
    'react-native': { Image: { getSize } },
    '@/utils/file-system': { IS_WEB: web, deleteFileIfExists(uri) {
      deleted.push(uri);
      if (deletionFails) throw new Error('delete failed');
    } },
    'expo-image-manipulator': { SaveFormat: { PNG: 'png' }, FlipType: { Horizontal: 'h', Vertical: 'v' },
      async manipulateAsync(uri, actions, options) {
        calls.push({ uri, actions: JSON.parse(JSON.stringify(actions)), options: JSON.parse(JSON.stringify(options)) });
        return manipulateAsync ? manipulateAsync(uri, actions) : { uri: `file://variant-${calls.length}` };
      } },
  };
  function read(name) {
    const module = { exports: {} };
    const code = ts.transpileModule(readFileSync(new URL(name, import.meta.url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    runInNewContext(code, { module, exports: module.exports, console: { warn() {} }, require(name) {
      if (name in dependencies) return dependencies[name];
      throw new Error(name);
    } });
    return module.exports;
  }
  const cache = read('./canvas-variant-cache.ts');
  dependencies['./canvas-variant-cache'] = cache;
  return { ...cache, ...read('./canvas-preview-cache.ts'), ...read('./flipped-image-cache.ts'), deleted, calls };
}

test('总览与精调共享缓存，最后宿主释放才删除派生文件，原图和小图保持不变', async () => {
  const h = load({ getSize(uri, success) { success(...(uri === 'file://small' ? [100, 200] : [4000, 3000])); } });
  const releaseA = h.retainDiyCanvasVariants(), releaseB = h.retainDiyCanvasVariants();
  const task = h.resolveDiyCanvasPreviewUri('file://original');
  assert.equal(h.resolveDiyCanvasPreviewUri('file://original'), task);
  assert.equal(await task, 'file://variant-1');
  assert.equal(await h.resolveDiyCanvasPreviewUri('file://small'), 'file://small');
  await h.resolveDiyFlippedImageUri('file://original', true, false);
  releaseA(); await flush();
  assert.deepEqual(h.deleted, []);
  assert.equal(h.getResolvedDiyCanvasPreviewUri('file://original'), 'file://variant-1');
  releaseB(); releaseB(); await flush();
  assert.deepEqual(h.deleted, ['file://variant-1', 'file://variant-2']);
  assert.equal(h.getResolvedDiyCanvasPreviewUri('file://original'), undefined);
  const releaseC = h.retainDiyCanvasVariants();
  assert.equal(await h.resolveDiyCanvasPreviewUri('file://original'), 'file://variant-3');
  releaseC(); await flush();
});

test('effect 重放和同帧宿主切换不提前清理，真实退出后重入重新生成', async () => {
  const h = load();
  const releaseA = h.retainDiyCanvasVariants();
  await h.resolveDiyCanvasPreviewUri('original');
  releaseA();
  const releaseB = h.retainDiyCanvasVariants();
  await flush();
  assert.deepEqual(h.deleted, []);
  assert.equal(await h.resolveDiyCanvasPreviewUri('original'), 'file://variant-1');
  releaseB(); await flush();
  const releaseC = h.retainDiyCanvasVariants();
  assert.equal(await h.resolveDiyCanvasPreviewUri('original'), 'file://variant-2');
  releaseC(); await flush();
});

test('退出取消排队任务，晚到原生结果删除且不覆盖重入缓存，新任务等待原生尾任务', async () => {
  const pending = [];
  const h = load({ manipulateAsync: () => new Promise(resolve => pending.push(resolve)) });
  const releaseA = h.retainDiyCanvasVariants();
  const old = h.resolveDiyCanvasPreviewUri('original');
  const queued = h.resolveDiyFlippedImageUri('original', true, false);
  const oldRejected = assert.rejects(old, /会话已结束/);
  const queuedRejected = assert.rejects(queued, /会话已结束/);
  await flush();
  releaseA(); await flush();
  const releaseB = h.retainDiyCanvasVariants();
  const next = h.resolveDiyCanvasPreviewUri('original');
  await flush();
  assert.equal(h.calls.length, 1);
  pending[0]({ uri: 'file://late' });
  await oldRejected; await queuedRejected; await flush();
  assert.deepEqual(h.deleted, ['file://late']);
  assert.equal(h.calls.length, 2, '旧排队翻转不能启动原生处理');
  assert.equal(h.getResolvedDiyCanvasPreviewUri('original'), undefined);
  assert.equal(h.resolveDiyCanvasPreviewUri('original'), next, '旧失败不能删除新任务');
  pending[1]({ uri: 'file://current' });
  assert.equal(await next, 'file://current');
  releaseB(); await flush();
  assert.deepEqual(h.deleted, ['file://late', 'file://current']);
});

test('普通预览与翻转共用原生队列，保持各自尺寸、PNG 和翻转顺序', async () => {
  const pending = [];
  const h = load({ manipulateAsync: () => new Promise(resolve => pending.push(resolve)) });
  const release = h.retainDiyCanvasVariants();
  const preview = h.resolveDiyCanvasPreviewUri('original');
  const flip = h.resolveDiyFlippedImageUri('original', true, true);
  await flush();
  assert.equal(h.calls.length, 1);
  pending[0]({ uri: 'file://preview' }); await preview; await flush();
  assert.equal(h.calls.length, 2);
  assert.deepEqual(h.calls.map(call => call.actions), [
    [{ resize: { width: 1024 } }],
    [{ resize: { width: 1536 } }, { flip: 'h' }, { flip: 'v' }],
  ]);
  assert.ok(h.calls.every(call => call.options.format === 'png' && call.options.compress === 1));
  pending[1]({ uri: 'file://flip' }); await flip;
  release(); await flush();
});

test('派生图预解码失败即释放文件，失败可重试，删除异常不阻断其他文件清理', async () => {
  let failed = false;
  const h = load({ deletionFails: true, getSize(uri, success, failure) {
    if (uri === 'file://variant-1' && !failed) { failed = true; failure(new Error('decode failed')); }
    else success(4000, 3000);
  } });
  const release = h.retainDiyCanvasVariants();
  await assert.rejects(h.resolveDiyCanvasPreviewUri('original'), /decode failed/);
  assert.deepEqual(h.deleted, ['file://variant-1']);
  assert.equal(await h.resolveDiyCanvasPreviewUri('original'), 'file://variant-2');
  await h.resolveDiyFlippedImageUri('original', true, false);
  release(); await flush();
  assert.deepEqual(h.deleted, ['file://variant-1', 'file://variant-2', 'file://variant-3']);
});

test('web 派生 URI 只清内存，不按本地文件删除', async () => {
  const h = load({ web: true });
  const release = h.retainDiyCanvasVariants();
  await h.resolveDiyCanvasPreviewUri('original');
  release(); await flush();
  assert.deepEqual(h.deleted, []);
  assert.equal(h.getResolvedDiyCanvasPreviewUri('original'), undefined);
});

test('同会话移除素材仅释放其派生链，其他画布与原图不受影响', async () => {
  const h = load();
  const releaseBoth = h.retainDiyCanvasVariants(['file://a', 'file://b']);
  const a = await h.resolveDiyFlippedImageUri('file://a', true, false);
  const aPreview = await h.resolveDiyCanvasPreviewUri(a);
  const bPreview = await h.resolveDiyCanvasPreviewUri('file://b');
  const releaseB = h.retainDiyCanvasVariants(['file://b']);
  releaseBoth(); await flush();
  assert.deepEqual(h.deleted, [a, aPreview]);
  assert.equal(h.getResolvedDiyCanvasPreviewUri('file://b'), bPreview);
  assert.equal(h.getResolvedDiyCanvasPreviewUri(a), undefined);
  releaseB(); await flush();
  assert.deepEqual(h.deleted, [a, aPreview, bPreview]);
  assert.ok(!h.deleted.includes('file://a') && !h.deleted.includes('file://b'));
});

test('共享来源与 effect 重放保留变体，最后一个来源租约释放才清理', async () => {
  const h = load();
  const releaseA = h.retainDiyCanvasVariants(['original']);
  const releaseB = h.retainDiyCanvasVariants(['original']);
  const preview = await h.resolveDiyCanvasPreviewUri('original');
  releaseA(); await flush();
  assert.deepEqual(h.deleted, []);
  releaseB();
  const releaseC = h.retainDiyCanvasVariants(['original']);
  await flush();
  assert.equal(await h.resolveDiyCanvasPreviewUri('original'), preview);
  assert.deepEqual(h.deleted, []);
  releaseC(); await flush();
  assert.deepEqual(h.deleted, [preview]);
});

test('两个独立导出事务均保护临时图，全部释放后才按可见来源回收', async () => {
  const h = load();
  const releaseCanvas = h.retainDiyCanvasVariants(['visible']);
  const releaseExportA = h.retainDiyCanvasVariants();
  const releaseExportB = h.retainDiyCanvasVariants();
  const removed = await h.resolveDiyCanvasPreviewUri('removed');
  releaseExportA(); releaseExportA(); await flush();
  assert.deepEqual(h.deleted, []);
  releaseExportB(); await flush();
  assert.deepEqual(h.deleted, [removed]);
  releaseCanvas(); await flush();
});

test('来源移除取消排队任务，已开始任务排空且旧结果不覆盖重新加入的同键', async () => {
  const pending = [];
  const h = load({ manipulateAsync: () => new Promise(resolve => pending.push(resolve)) });
  const releaseA = h.retainDiyCanvasVariants(['original']);
  const old = h.resolveDiyCanvasPreviewUri('original');
  const queued = h.resolveDiyFlippedImageUri('original', true, false);
  const oldRejected = assert.rejects(old, /会话已结束/);
  const queuedRejected = assert.rejects(queued, /会话已结束/);
  await flush();
  const releaseOther = h.retainDiyCanvasVariants(['other']);
  releaseA(); await flush();
  const releaseNew = h.retainDiyCanvasVariants(['original']);
  const current = h.resolveDiyCanvasPreviewUri('original');
  pending[0]({ uri: 'file://old' });
  await oldRejected; await queuedRejected; await flush();
  assert.equal(h.calls.length, 2, '废弃排队翻转不启动，新任务等待旧 native 排空');
  assert.deepEqual(h.deleted, ['file://old']);
  assert.equal(h.resolveDiyCanvasPreviewUri('original'), current);
  pending[1]({ uri: 'file://current' });
  assert.equal(await current, 'file://current');
  releaseOther(); releaseNew(); await flush();
  assert.deepEqual(h.deleted, ['file://old', 'file://current']);
});

test('派生文件被另一画布直接使用时保留，解除直接引用后再删除', async () => {
  const h = load();
  const releaseSource = h.retainDiyCanvasVariants(['original']);
  const preview = await h.resolveDiyCanvasPreviewUri('original');
  const releaseDerived = h.retainDiyCanvasVariants([preview]);
  releaseSource(); await flush();
  assert.deepEqual(h.deleted, []);
  releaseDerived(); await flush();
  assert.deepEqual(h.deleted, [preview]);
});
