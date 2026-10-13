import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import ts from 'typescript';
import { zlibSync } from 'fflate';
const require = createRequire(import.meta.url);
const cache = new Map();
function load(name) {
  const filename = path.resolve(name);
  if (cache.has(filename)) return cache.get(filename);
  const module = { exports: {} };
  cache.set(filename, module.exports);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  new Function('require', 'module', 'exports', code)(specifier => {
    if (!specifier.startsWith('.')) return require(specifier);
    return load(path.resolve(path.dirname(filename), specifier + '.ts'));
  }, module, module.exports);
  return module.exports;
}
const decoder = load('features/diy/image/png-alpha-decoder.ts');
const detection = load('features/diy/image/line-art-inner-clip-detection.ts');
const cooperative = load('features/diy/image/cooperative-task.ts');
function png(width, height, filter = 0) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width); header.writeUInt32BE(height, 4);
  header[8] = 8; header[9] = 6;
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    rows[y * (width * 4 + 1)] = filter;
    for (let x = 0; x < width * 4; x++) rows[y * (width * 4 + 1) + 1 + x] = (x * 13 + y * 17) % 256;
  }
  function chunk(kind, data) {
    const result = Buffer.alloc(data.length + 12);
    result.writeUInt32BE(data.length); result.write(kind, 4); result.set(data, 8);
    return result;
  }
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR',header), chunk('IDAT',zlibSync(rows)), chunk('IEND',Buffer.alloc(0))]);
}
test('分片 PNG 在五种滤波模式下与同步解析逐像素一致', async () => {
  for (let filter = 0; filter <= 4; filter++) {
    const bytes = png(160, 240, filter);
    const actual = await decoder.decodePngAlphaAsync(bytes);
    assert.deepEqual(actual, decoder.decodePngAlpha(bytes));
    if (filter === 0) {
      const expected = Uint8Array.from({ length: 160 * 240 }, (_, index) =>
        (((index % 160) * 4 + 3) * 13 + Math.floor(index / 160) * 17) % 256);
      assert.deepEqual(actual.alpha, expected);
    }
  }
  assert.equal(await decoder.decodePngAlphaAsync(new Uint8Array([1,2,3])), undefined);
});
test('分片扫描保留圆角轮廓与无效素材结果', async () => {
  const width = 300, height = 600, alpha = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const dx = Math.max(40 - x, x - 260, 0), dy = Math.max(40 - y, y - 560, 0);
    const radius = Math.hypot(dx, dy);
    if (radius >= 27 && radius <= 30) alpha[y * width + x] = 255;
  }
  const image = {width, height, alpha};
  const expected = detection.detectDiyLineArtInnerClip(image);
  assert.ok(expected);
  assert.deepEqual(await detection.detectDiyLineArtInnerClipAsync(image), expected);
  assert.equal(await detection.detectDiyLineArtInnerClipAsync({width:2,height:2,alpha:new Uint8Array(4)}), undefined);
});
test('长任务分片时定时器能在解析结束前执行', async () => {
  let timerRan = false;
  setTimeout(() => { timerRan = true; }, 0);
  function* task() {
    for (let n = 0; n < 3; n++) {
      const end = Date.now() + 10;
      while (Date.now() < end) { /* 模拟逐像素任务 */ }
      yield;
    }
    return 42;
  }
  assert.equal(await cooperative.runCooperativeTask(task()), 42);
  assert.equal(timerRan, true);
});
