/**
 * 选图格式判定的零依赖回归测试（沿用仓库 node:test 约定）。
 *
 * 运行：node --test --experimental-strip-types features/diy-editor/image-format.test.mjs
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  classifyDiyImageAsset,
  isAnimatedWebpHeader,
  isGifHeader,
  isPngHeader,
  isWebpHeader,
} from './image-format.ts';

function bytes(...values) {
  return new Uint8Array(values);
}

function ascii(text) {
  return bytes(...Array.from(text, (char) => char.charCodeAt(0)));
}

function concat(...chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const output = new Uint8Array(total);
  let offset = 0;

  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }

  return output;
}

function uint32LE(value) {
  return bytes(
    value & 0xff,
    (value >> 8) & 0xff,
    (value >> 16) & 0xff,
    (value >> 24) & 0xff
  );
}

function webpChunk(id, payload) {
  const padding = payload.length % 2 === 1 ? bytes(0) : bytes();
  return concat(ascii(id), uint32LE(payload.length), payload, padding);
}

function buildWebp(...chunks) {
  const body = concat(...chunks);
  return concat(ascii('RIFF'), uint32LE(body.length + 4), ascii('WEBP'), body);
}

const PNG = concat(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), ascii('fake-png-body'));
const JPEG = concat(bytes(0xff, 0xd8, 0xff, 0xe0), ascii('JFIF'));
const GIF87A = concat(ascii('GIF87a'), bytes(0x10, 0x00, 0x10, 0x00));
const GIF89A = concat(ascii('GIF89a'), bytes(0x10, 0x00, 0x10, 0x00));

// VP8X 扩展块：payload[0] 是标志位，ANIMATION_FLAG = 0x02。
function vp8x(flags) {
  return webpChunk('VP8X', bytes(flags, 0, 0, 0, 0x0f, 0x00, 0x00, 0x0f, 0x00, 0x00));
}

const STATIC_WEBP_LOSSY = buildWebp(webpChunk('VP8 ', concat(bytes(0, 0, 0), ascii('fake-lossy'))));
const STATIC_WEBP_LOSSLESS = buildWebp(webpChunk('VP8L', concat(bytes(0x2f, 0, 0, 0), ascii('fake-lossless'))));
const STATIC_WEBP_EXTENDED = buildWebp(vp8x(0x00), webpChunk('VP8 ', concat(bytes(0, 0, 0), ascii('frame'))));
const ANIMATED_WEBP_FLAG = buildWebp(vp8x(0x02), webpChunk('ANMF', concat(bytes(0, 0, 0), ascii('frame'))));
const ANIMATED_WEBP_ANIM = buildWebp(vp8x(0x00), webpChunk('ANIM', bytes(0, 0, 0, 0, 0, 0)));

test('识别 GIF 文件头', () => {
  assert.equal(isGifHeader(GIF87A), true);
  assert.equal(isGifHeader(GIF89A), true);
  assert.equal(isGifHeader(PNG), false);
});

test('识别 PNG 与 WebP 文件头', () => {
  assert.equal(isPngHeader(PNG), true);
  assert.equal(isPngHeader(JPEG), false);
  assert.equal(isWebpHeader(STATIC_WEBP_LOSSY), true);
  assert.equal(isWebpHeader(PNG), false);
});

test('静态 WebP 不被判定为动画', () => {
  assert.equal(isAnimatedWebpHeader(STATIC_WEBP_LOSSY), false);
  assert.equal(isAnimatedWebpHeader(STATIC_WEBP_LOSSLESS), false);
  assert.equal(isAnimatedWebpHeader(STATIC_WEBP_EXTENDED), false);
});

test('动画 WebP 被判定为动画', () => {
  assert.equal(isAnimatedWebpHeader(ANIMATED_WEBP_FLAG), true);
  assert.equal(isAnimatedWebpHeader(ANIMATED_WEBP_ANIM), true);
});

test('字节可读时以文件头结论为准', () => {
  assert.equal(classifyDiyImageAsset({ headBytes: PNG }), 'static-image');
  assert.equal(classifyDiyImageAsset({ headBytes: JPEG }), 'static-image');
  assert.equal(classifyDiyImageAsset({ headBytes: GIF87A }), 'gif');
  assert.equal(classifyDiyImageAsset({ headBytes: GIF89A, mimeType: 'image/png' }), 'gif');
  assert.equal(classifyDiyImageAsset({ headBytes: STATIC_WEBP_LOSSY, mimeType: 'image/webp' }), 'static-image');
  assert.equal(
    classifyDiyImageAsset({ headBytes: STATIC_WEBP_LOSSY, fileName: 'x.webp', mimeType: 'image/webp' }),
    'static-image'
  );
  assert.equal(classifyDiyImageAsset({ headBytes: ANIMATED_WEBP_FLAG, mimeType: 'image/webp' }), 'animated-webp');
  assert.equal(classifyDiyImageAsset({ headBytes: ANIMATED_WEBP_ANIM }), 'animated-webp');
});

test('未知字节不被误判为动图', () => {
  // 例如从相册拿到的 HEIC，编辑器会走各自分支；这里只保证不被当成动图拦下。
  const heic = concat(bytes(0, 0, 0, 0x18), ascii('ftypheic'));
  assert.equal(classifyDiyImageAsset({ headBytes: heic }), 'static-image');
  const riffButNotWebp = concat(ascii('RIFF'), uint32LE(12), ascii('AVI '));
  assert.equal(classifyDiyImageAsset({ headBytes: riffButNotWebp }), 'static-image');
});

test('文件头读取失败时按 mime / 文件名兜底', () => {
  assert.equal(classifyDiyImageAsset({ headBytes: null, mimeType: 'image/gif' }), 'gif');
  assert.equal(classifyDiyImageAsset({ headBytes: null, fileName: 'a.GIF' }), 'gif');
  assert.equal(classifyDiyImageAsset({ headBytes: null, mimeType: 'image/webp' }), 'static-image');
  assert.equal(classifyDiyImageAsset({ headBytes: null, fileName: 'a.webp' }), 'static-image');
  assert.equal(classifyDiyImageAsset({}), 'static-image');
});

test('空 / 截断字节不抛异常', () => {
  assert.equal(classifyDiyImageAsset({ headBytes: bytes() }), 'static-image');
  assert.equal(classifyDiyImageAsset({ headBytes: bytes(0x52, 0x49) }), 'static-image');
  assert.equal(isAnimatedWebpHeader(bytes()), false);
  assert.equal(isAnimatedWebpHeader(concat(ascii('RIFF'), uint32LE(100), ascii('WEBP'))), false);
  // VP8X 块头被截断在标志位之前，不应判定为动画。
  const truncatedVp8x = buildWebp(concat(ascii('VP8X'), uint32LE(10)));
  assert.equal(isAnimatedWebpHeader(truncatedVp8x), false);
});
