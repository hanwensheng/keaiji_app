import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const flush = () => new Promise(resolve => setImmediate(resolve));
function load({ getSize = (_uri, success) => success(4000, 3000), manipulateAsync, web = false, deletionFails = false } = {}) {
  const deleted = [], calls = [], timers = new Map();
  const dependencies = {
    './canvas-variant-files': { prepareDiyCanvasVariantFiles() {}, adoptDiyCanvasVariantFile: uri => uri },
    'react-native': { Image: { getSize } },
    '@/utils/file-system': { IS_WEB: web, deleteFileIfExists(uri) {
      deleted.push(uri);
      if (typeof deletionFails === 'function' ? deletionFails(uri) : deletionFails) throw new Error('delete failed');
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
    runInNewContext(code, { module, exports: module.exports, console: { warn() {} },
      setTimeout(callback, delay) { const token = Symbol(); timers.set(token, { callback, delay }); return token; },
      clearTimeout(token) { timers.delete(token); }, require(name) {
      if (name in dependencies) return dependencies[name];
      throw new Error(name);
    } });
    return module.exports;
  }
  const cache = read('./canvas-variant-cache.ts');
  dependencies['./canvas-variant-cache'] = cache;
  return { ...cache, ...read('./canvas-preview-cache.ts'), ...read('./flipped-image-cache.ts'), deleted, calls,
    timers, runRetry() { const pending = [...timers.values()]; timers.clear(); pending.forEach(item => item.callback()); } };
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
  assert.deepEqual(h.deleted, ['file://variant-1', 'file://variant-2', 'file://variant-3', 'file://variant-1']);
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

const flipKey = (uri, x, y) => 'flip:' + uri + '\u0000' + (x ? 1 : 0) + (y ? 1 : 0);

test('同图 X→Y→原图→X 复用已生成方向和预览，删除素材才释放派生链', async () => {
  const h = load();
  const releaseX = h.retainDiyCanvasVariants(['original'], [flipKey('original', true, false)]);
  const x = await h.resolveDiyFlippedImageUri('original', true, false);
  const xPreview = await h.resolveDiyCanvasPreviewUri(x);
  const originalPreview = await h.resolveDiyCanvasPreviewUri('original');
  const releaseY = h.retainDiyCanvasVariants(['original'], [flipKey('original', false, true)]);
  releaseX(); await flush();
  assert.deepEqual(h.deleted, []);
  const y = await h.resolveDiyFlippedImageUri('original', false, true);
  const yPreview = await h.resolveDiyCanvasPreviewUri(y);
  assert.equal(await h.resolveDiyCanvasPreviewUri('original'), originalPreview);
  assert.ok(!h.deleted.includes(y) && !h.deleted.includes(yPreview));
  const releaseUnflipped = h.retainDiyCanvasVariants(['original'], []);
  releaseY(); await flush();
  assert.deepEqual(h.deleted, []);
  assert.equal(h.getResolvedDiyFlippedImageUri('original', true, false), x, '切回首帧同步获得缓存 URI');
  const conversions = h.calls.length;
  assert.equal(await h.resolveDiyFlippedImageUri('original', true, false), x);
  assert.equal(await h.resolveDiyCanvasPreviewUri(x), xPreview);
  assert.equal(await h.resolveDiyFlippedImageUri('original', false, true), y);
  assert.equal(await h.resolveDiyCanvasPreviewUri(y), yPreview);
  assert.equal(h.calls.length, conversions, '重复操作不再进行原生翻转、缩图或重新编码');
  releaseUnflipped(); await flush();
  assert.deepEqual(new Set(h.deleted), new Set([x, xPreview, y, yPreview, originalPreview]));
  assert.equal(h.getResolvedDiyFlippedImageUri('original', true, false), undefined);
});

test('同源多个副本和画布共享当前及历史方向，导出保护解除后仍可复用', async () => {
  const h = load();
  const releaseA = h.retainDiyCanvasVariants(['original'], [flipKey('original', true, false)]);
  const releaseB = h.retainDiyCanvasVariants(['original'], [flipKey('original', false, true)]);
  const x = await h.resolveDiyFlippedImageUri('original', true, false);
  const y = await h.resolveDiyFlippedImageUri('original', false, true);
  const releaseExport = h.retainDiyCanvasVariants();
  releaseA(); await flush();
  assert.deepEqual(h.deleted, []);
  releaseExport(); await flush();
  assert.deepEqual(h.deleted, []);
  assert.equal(await h.resolveDiyFlippedImageUri('original', false, true), y);
  releaseB(); await flush();
  assert.deepEqual(h.deleted, [x, y]);
});

test('多图历史方向按最近使用预算淘汰，当前方向和其他画布直接引用不被误删', async () => {
  const h = load();
  const roots = Array.from({ length: h.DIY_MAX_REUSABLE_FLIP_VARIANTS + 2 }, (_, i) => 'source-' + i);
  let release = h.retainDiyCanvasVariants(roots, [flipKey(roots[0], true, false)]);
  const variants = [], previews = [];
  for (const source of roots) {
    const next = h.retainDiyCanvasVariants(roots, [flipKey(source, true, false)]);
    release(); release = next; await flush();
    const variant = await h.resolveDiyFlippedImageUri(source, true, false);
    variants.push(variant); previews.push(await h.resolveDiyCanvasPreviewUri(variant));
  }
  // 最早生成的方向已被预算淘汰，正在显示的最后一个方向受保护。
  assert.equal(h.getResolvedDiyFlippedImageUri(roots[0], true, false), undefined);
  assert.ok(h.deleted.includes(variants[0]) && h.deleted.includes(previews[0]));
  assert.ok(!h.deleted.includes(variants.at(-1)));
  // 再次使用最老的剩余方向，把它移到最近使用位置。
  const reused = h.getResolvedDiyFlippedImageUri(roots[1], true, false);
  assert.equal(reused, variants[1]);
  const releaseDirect = h.retainDiyCanvasVariants([previews[2]], []);
  const unflipped = h.retainDiyCanvasVariants(roots, []);
  release(); release = unflipped; await flush();
  assert.equal(h.getResolvedDiyFlippedImageUri(roots[2], true, false), undefined, '最久未用的历史方向被淘汰');
  assert.equal(h.getResolvedDiyFlippedImageUri(roots[1], true, false), reused, '最近命中的方向继续复用');
  assert.ok(!h.deleted.includes(previews[2]), '另一画布直接使用的预览文件仍保留');
  releaseDirect(); await flush();
  assert.ok(h.deleted.includes(previews[2]));
  release(); await flush();
  assert.ok(variants.every(uri => h.deleted.includes(uri)));
});

test('同图翻转切换拒绝废弃排队任务，晚到结果清理且新任务等待 native 排空', async () => {
  const pending = [];
  const h = load({ manipulateAsync: () => new Promise(resolve => pending.push(resolve)) });
  const releaseX = h.retainDiyCanvasVariants(['original'], [flipKey('original', true, false)]);
  const old = h.resolveDiyFlippedImageUri('original', true, false);
  const rejected = assert.rejects(old, /会话已结束/);
  await flush();
  const releaseY = h.retainDiyCanvasVariants(['original'], [flipKey('original', false, true)]);
  releaseX(); await flush();
  const current = h.resolveDiyFlippedImageUri('original', false, true);
  await flush();
  assert.equal(h.calls.length, 1);
  pending[0]({ uri: 'file://old-x' }); await rejected; await flush();
  assert.deepEqual(h.deleted, ['file://old-x']);
  assert.equal(h.calls.length, 2);
  pending[1]({ uri: 'file://current-y' }); await current;
  releaseY(); await flush();
  assert.deepEqual(h.deleted, ['file://old-x', 'file://current-y']);
});

test('临时删除失败自动重试，成功即移出重试集合，永久失败有次数上限', async () => {
  let failing = true;
  const h = load({ deletionFails: () => failing });
  const release = h.retainDiyCanvasVariants();
  await h.resolveDiyCanvasPreviewUri('original');
  release(); await flush();
  assert.equal(h.deleted.length, 1);
  assert.equal([...h.timers.values()][0].delay, 1000);
  failing = false;
  h.runRetry(); await flush();
  assert.equal(h.deleted.length, 2);
  assert.equal(h.timers.size, 0);
  const permanent = load({ deletionFails: true });
  const releasePermanent = permanent.retainDiyCanvasVariants();
  await permanent.resolveDiyCanvasPreviewUri('original');
  releasePermanent(); await flush();
  for (const delay of [1000, 5000, 30000]) {
    assert.equal([...permanent.timers.values()][0].delay, delay);
    permanent.runRetry(); await flush();
  }
  assert.equal(permanent.deleted.length, 4);
  assert.equal(permanent.timers.size, 0);
  const releaseNext = permanent.retainDiyCanvasVariants();
  releaseNext(); await flush();
  assert.equal(permanent.deleted.length, 5, '下一次会话仍保留失败记录供重试');
});

test('删除补试前重新检查直接引用和完整事务，不误删重新被画布持有的文件', async () => {
  let failing = true;
  const h = load({ deletionFails: () => failing });
  const release = h.retainDiyCanvasVariants();
  const uri = await h.resolveDiyCanvasPreviewUri('original');
  release(); await flush();
  const releaseDirect = h.retainDiyCanvasVariants([uri], []);
  failing = false;
  h.runRetry(); await flush();
  assert.deepEqual(h.deleted, [uri]);
  releaseDirect(); await flush();
  assert.deepEqual(h.deleted, [uri, uri]);
  assert.equal(h.timers.size, 0);
});
