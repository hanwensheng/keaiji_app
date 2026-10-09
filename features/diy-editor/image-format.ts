/**
 * DIY 选图阶段的图片格式判定。
 *
 * 编辑器在 Android 上通过 react-native-svg 渲染用户图片，底层 Fresco 遇到多帧图片
 * （GIF、动画 WebP）时拿不到可用的 Bitmap：原生 ImageView 会在 null Bitmap 上调用
 * getWidth() 直接崩溃；动画 WebP 还会让 3D 纹理静默为空。因此需要在用户选图时
 * 就识别并拦截动图。
 *
 * 本模块保持零依赖、零副作用（不引用任何平台 API），便于用 node:test 直接回归。
 */

/** 选图判定结果。除 static-image 外都会被 DIY 编辑器拒绝。 */
export type DiyImageFormatKind = 'gif' | 'animated-webp' | 'static-image';

export type DiyImageFormatInput = {
  /** 原始文件名，用于拿不到文件头时的兜底判断。 */
  fileName?: string | null;
  /** 相册返回的 MIME 类型，用于拿不到文件头时的兜底判断。 */
  mimeType?: string | null;
  /** 文件头字节；为空表示读取失败，只按 mime/文件名兜底。 */
  headBytes?: Uint8Array | null;
};

/** WebP 扩展块 VP8X 的动画标志位（libwebp WebPFeatureFlags.ANIMATION_FLAG）。 */
const WEBP_VP8X_ANIMATION_FLAG = 0x02;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function asciiAt(bytes: Uint8Array, start: number, length: number) {
  if (start < 0 || start + length > bytes.length) {
    return null;
  }

  let text = '';

  for (let index = 0; index < length; index += 1) {
    text += String.fromCharCode(bytes[start + index]);
  }

  return text;
}

function readUint32LE(bytes: Uint8Array, start: number) {
  return (
    ((bytes[start] | (bytes[start + 1] << 8) | (bytes[start + 2] << 16) | (bytes[start + 3] << 24)) >>> 0)
  );
}

/** GIF87a / GIF89a 文件头。任何 GIF 都按动图处理，避免多帧解码进入画布。 */
export function isGifHeader(bytes: Uint8Array) {
  const magic = asciiAt(bytes, 0, 6);

  return magic === 'GIF87a' || magic === 'GIF89a';
}

export function isPngHeader(bytes: Uint8Array) {
  if (bytes.length < PNG_SIGNATURE.length) {
    return false;
  }

  return PNG_SIGNATURE.every((value, index) => bytes[index] === value);
}

export function isJpegHeader(bytes: Uint8Array) {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

export function isWebpHeader(bytes: Uint8Array) {
  return asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'WEBP';
}

/**
 * 判断 WebP 是否为动画。
 *
 * 动画 WebP 必然使用扩展格式 VP8X 并携带动画标志位（ANIM/ANMF 帧数据），
 * 单帧有损（VP8 ）与单帧无损（VP8L）都不会出现 VP8X。按块扫描可以同时覆盖
 * 「VP8X 标志位置位」和「直接出现 ANIM 块」两种写法。
 */
export function isAnimatedWebpHeader(bytes: Uint8Array) {
  if (!isWebpHeader(bytes)) {
    return false;
  }

  let offset = 12;

  while (offset + 8 <= bytes.length) {
    const chunkId = asciiAt(bytes, offset, 4);
    const chunkSize = readUint32LE(bytes, offset + 4);
    const payloadOffset = offset + 8;

    if (chunkId === 'ANIM') {
      return true;
    }

    if (chunkId === 'VP8X') {
      if (payloadOffset < bytes.length && (bytes[payloadOffset] & WEBP_VP8X_ANIMATION_FLAG) !== 0) {
        return true;
      }

      // 标志位未置位时不能直接判静态：部分实现把动画声明放在后续 ANIM 块，
      // 继续扫描，遇到单帧位流再返回静态。
    }

    // 单帧位流先于扩展块出现，说明这是普通静态 WebP。
    if (chunkId === 'VP8 ' || chunkId === 'VP8L') {
      return false;
    }

    // 其余块（ICCP/ALPH/EXIF/XMP 等）按规范跳过，块长度为奇数时补 1 字节对齐。
    offset = payloadOffset + chunkSize + (chunkSize % 2);
  }

  return false;
}

function looksLikeGifFile(fileName?: string | null, mimeType?: string | null) {
  if (mimeType?.toLowerCase().includes('gif')) {
    return true;
  }

  return Boolean(fileName && /\.gif$/i.test(fileName.split(/[?#]/)[0]));
}

/**
 * 判定选中图片能否进入 DIY 编辑器。
 *
 * 判定优先级：文件头字节 > MIME 类型 > 文件名后缀。文件头可读时以字节结论为准，
 * 避免 mime 误标把静态图当作动图拦掉；文件头不可读时只拦 GIF，静态 WebP 必须放行。
 */
export function classifyDiyImageAsset({
  fileName,
  mimeType,
  headBytes,
}: DiyImageFormatInput): DiyImageFormatKind {
  const bytes = headBytes && headBytes.length > 0 ? headBytes : null;

  if (bytes) {
    if (isGifHeader(bytes)) {
      return 'gif';
    }

    if (isAnimatedWebpHeader(bytes)) {
      return 'animated-webp';
    }

    if (isWebpHeader(bytes) || isPngHeader(bytes) || isJpegHeader(bytes)) {
      return 'static-image';
    }
  }

  return looksLikeGifFile(fileName, mimeType) ? 'gif' : 'static-image';
}
