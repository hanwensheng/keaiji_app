import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';
import { zlibSync } from 'fflate';

const require = createRequire(import.meta.url);
function setup(bytes, { bounded, nativeFailure = false, headerFailure = false } = {}) {
  const cache = new Map();
  const timers = [];
  const resizes = [];
  const readUris = [];
  let reads = 0, clock = 0, owners = 0;
  function load(file) {
    const url = new URL(file, import.meta.url);
    if (cache.has(url.href)) return cache.get(url.href);
    const exports = {};
    cache.set(url.href, exports);
    const code = ts.transpileModule(readFileSync(url, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
    runInNewContext(code, { exports, Uint8Array, Map, Date: { now: () => clock += 9 },
      setTimeout(fn) { timers.push(fn); },
      require(name) {
        if (name === '@/utils/file-system') return { IS_WEB: false,
          readFileHeaderBytes: async (_uri, length) => headerFailure ? null : bytes.subarray(0, length),
          readFileBytes: async uri => { reads++; readUris.push(uri); return uri === 'file:///bounded.png' ? bounded : bytes; } };
        if (name === './canvas-variant-cache') return {
          adoptDiyCanvasVariantFile: uri => uri,
          resolveDiyCanvasImageSize: async () => ({ width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }),
          resolveDiyCanvasVariant: (_key, _uri, create) => create(),
          retainDiyCanvasVariants: () => { owners++; return () => { owners--; }; },
        };
        if (name === 'expo-image-manipulator') return { SaveFormat: { PNG: 'png' },
          manipulateAsync: async (uri, actions) => {
            resizes.push({ uri, actions });
            if (nativeFailure) throw new Error('native resize failed');
            return { uri: 'file:///bounded.png' };
          } };
        if (name === '@/api') return { debugLog() {} };
        if (name.startsWith('.')) return load(name + '.ts');
        return require(name);
      },
    });
    return exports;
  }
  const module = load('./cutout-outline.ts');
  async function finish(promise) {
    let done = false;
    const result = promise.finally(() => { done = true; });
    for (let rounds = 0; !done; rounds++) {
      assert.ok(rounds < 10000, '异步解析应有限结束');
      await Promise.resolve();
      timers.shift()?.();
    }
    return result;
  }
  return { ...module, finish, timers, resizes, readUris, get reads() { return reads; }, get owners() { return owners; } };
}
function png(width, height, alpha) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 6;
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    rows[y * (width * 4 + 1) + x * 4 + 4] = alpha[y * width + x];
  }
  function chunk(type, data) {
    const result = Buffer.alloc(data.length + 12);
    result.writeUInt32BE(data.length); result.write(type, 4); result.set(data, 8); return result;
  }
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),
    chunk('IHDR', header), chunk('IDAT', zlibSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

test('分片解析保留外边界、孔洞与 Alpha 阈值，任务期间可处理定时器', async () => {
  const width = 3, height = 3, alpha = Uint8Array.from([255,16,255,255,15,255,255,255,255]);
  const h = setup(png(width, height, alpha));
  const pending = h.resolveDiyCutoutOutline('file:///cutout.png');
  assert.equal(h.getCachedDiyCutoutOutline('file:///cutout.png'), undefined);
  assert.equal(pending, h.resolveDiyCutoutOutline('file:///cutout.png'), '同 URI 共用任务');
  for (let i = 0; i < 20 && !h.timers.length; i++) await Promise.resolve();
  assert.ok(h.timers.length > 0, '解析应让出宏任务，不能同步阻塞至结束');
  const result = await h.finish(pending);
  assert.equal(result.path, 'M0 0L3 0L3 3L0 3L0 0ZM2 1L1 1L1 2L2 2L2 1Z');
  assert.equal(result.width, width); assert.equal(result.height, height);
  assert.equal(result.path, h.getDiyCutoutOutlinePathForTest({ width, height, alpha }).path);
  assert.equal(await h.resolveDiyCutoutOutline('file:///cutout.png'), result);
  assert.equal(h.getCachedDiyCutoutOutline('file:///cutout.png'), result, '副本首帧同步复用相同对象');
  assert.equal(h.getCachedDiyCutoutOutline('file:///other.png'), undefined);
  assert.equal(h.reads, 1);
  assert.equal(h.owners, 0);
});

test('无效 PNG 与空 URI 保留失败缓存，不触发反复解析', async () => {
  const h = setup(new Uint8Array([1,2,3]));
  assert.equal(await h.resolveDiyCutoutOutline(), undefined);
  assert.equal(h.reads, 0);
  assert.equal(await h.finish(h.resolveDiyCutoutOutline('file:///invalid')), undefined);
  assert.equal(await h.resolveDiyCutoutOutline('file:///invalid'), undefined);
  assert.equal(h.reads, 1);
});

test('大 PNG 只解析原生缩小后的轮廓输入，保持原比例和 512px 上限', async () => {
  const bytes = png(600, 900, new Uint8Array(600 * 900).fill(255));
  const bounded = png(341, 512, new Uint8Array(341 * 512).fill(255));
  const h = setup(bytes, { bounded });
  const result = await h.finish(h.resolveDiyCutoutOutline('file:///original.png'));
  assert.equal(h.resizes.length, 1);
  assert.equal(h.resizes[0].uri, 'file:///original.png');
  assert.equal(h.resizes[0].actions[0].resize.width, 341);
  assert.equal(h.resizes[0].actions[0].resize.height, 512);
  assert.equal(result.width, 341); assert.equal(result.height, 512);
  assert.equal(result.path, 'M0 0L341 0L341 512L0 512L0 0Z');
  assert.deepEqual(h.readUris, ['file:///bounded.png'], '不完整读取高清原图');
  assert.equal(h.owners, 0);
});

test('原生缩图失败仍按原 PNG 解析，不影响原图与轮廓结果', async () => {
  const width = 600, height = 2, alpha = new Uint8Array(width * height).fill(255);
  const h = setup(png(width, height, alpha), { nativeFailure: true });
  const result = await h.finish(h.resolveDiyCutoutOutline('file:///original.png'));
  assert.equal(h.resizes.length, 1);
  assert.equal(result.path, h.getDiyCutoutOutlinePathForTest({ width, height, alpha }).path);
  assert.deepEqual(h.readUris, ['file:///original.png']);
  assert.equal(h.owners, 0);
});

test('不支持文件头读取时回退完整读取，非 PNG 不通过原生转码伪造轮廓', async () => {
  const bytes = png(2, 2, new Uint8Array(4).fill(255));
  const h = setup(bytes, { headerFailure: true });
  assert.ok(await h.finish(h.resolveDiyCutoutOutline('file:///cutout.png')));
  assert.equal(h.reads, 1);
  const jpeg = setup(new Uint8Array([255,216,255,224,0,0,0,0]));
  assert.equal(await jpeg.finish(jpeg.resolveDiyCutoutOutline('file:///not-png.jpg')), undefined);
  assert.equal(jpeg.resizes.length, 0);
});
