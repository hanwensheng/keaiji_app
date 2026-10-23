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

test('只还原 Alpha 与独立编码的 RGBA/灰度透明图逐像素一致（8/16 位及五种滤波）', async () => {
  const paeth = (a, b, c) => {
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (const channels of [2, 4]) for (const bits of [8, 16]) for (let filter = 0; filter <= 4; filter++) {
    const width = 37, height = 51, stride = channels * bits / 8, rowLength = width * stride;
    const pixels = Uint8Array.from({ length: rowLength * height }, (_, i) => (i * 73 + Math.floor(i / 19) * 29) % 256);
    const expected = Uint8Array.from({ length: width * height }, (_, i) => pixels[i * stride + (channels - 1) * bits / 8]);
    const rows = Buffer.alloc((rowLength + 1) * height);
    for (let y = 0; y < height; y++) {
      rows[y * (rowLength + 1)] = filter;
      for (let x = 0; x < rowLength; x++) {
        const i = y * rowLength + x;
        const left = x >= stride ? pixels[i - stride] : 0;
        const up = y ? pixels[i - rowLength] : 0;
        const ul = y && x >= stride ? pixels[i - rowLength - stride] : 0;
        const predictor = [0, left, up, Math.floor((left + up) / 2), paeth(left, up, ul)][filter];
        rows[y * (rowLength + 1) + 1 + x] = (pixels[i] - predictor) & 255;
      }
    }
    const chunk = (kind, data) => {
      const out = Buffer.alloc(data.length + 12); out.writeUInt32BE(data.length); out.write(kind, 4); out.set(data, 8); return out;
    };
    const header = Buffer.alloc(13); header.writeUInt32BE(width); header.writeUInt32BE(height, 4); header[8] = bits; header[9] = channels === 2 ? 4 : 6;
    const bytes = Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', header), chunk('IDAT', zlibSync(rows)), chunk('IEND', Buffer.alloc(0))]);
    assert.deepEqual((await decoder.decodePngAlphaAsync(bytes)).alpha, expected);
  }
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
test('线稿实心外轮廓覆盖侧边与圆角，填满镜头内线且不采用内侧缩进', () => {
  const width = 100, height = 200, alpha = new Uint8Array(width * height);
  const inside = (x, y, inset, radius) => {
    if (x < inset || x >= width - inset || y < inset || y >= height - inset) return false;
    const dx = Math.max(inset + radius - x, x - (width - inset - radius), 0);
    const dy = Math.max(inset + radius - y, y - (height - inset - radius), 0);
    return Math.hypot(dx, dy) <= radius;
  };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (inside(x, y, 0, 15) && (!inside(x, y, 2, 13) || (y === 40 && x > 15 && x < 85))) {
      alpha[y * width + x] = 255;
    }
  }
  const clip = detection.detectDiyLineArtInnerClip({ width, height, alpha });
  assert.ok(clip?.silhouettePath);
  const points = clip.silhouettePath.slice(1, -1).split('L').map(pair => pair.split(' ').map(Number));
  const contains = (x, y) => {
    let result = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, yi] = points[i], [xj, yj] = points[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) result = !result;
    }
    return result;
  };
  for (let y = 0; y < height; y++) {
    const row = alpha.subarray(y * width, (y + 1) * width);
    const first = row.indexOf(255), last = row.lastIndexOf(255);
    for (let x = 0; x < width; x++) {
      assert.equal(contains((x + 0.5) * 220 / width, (y + 0.5) * 460 / height),
        first >= 0 && x >= first && x <= last, `轮廓像素 ${x},${y}`);
    }
  }
  assert.ok(points.length < height * 2, '直边省略共线点');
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
