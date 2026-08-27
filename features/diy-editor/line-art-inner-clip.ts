import { readFileBytes } from '@/utils/file-system';

import {
  detectDiyLineArtInnerClip,
  type DiyLineArtInnerClip,
} from './line-art-inner-clip-detection';
import { decodePngAlpha } from './png-alpha-decoder';

export type { DiyLineArtInnerClip } from './line-art-inner-clip-detection';

const clipCache = new Map<string, Promise<DiyLineArtInnerClip | undefined>>();

/** 线稿图预览最大宽度(像素)。展示与圆角检测只依赖轮廓信息，用 OSS 缩略图即可，
 * 避免纯 JS 解码 1885×3902 高清线稿阻塞 JS 线程（真机实测 5s+）。
 * 尺寸读取与合成链路仍走原始高清 URL，不受影响。 */
const LINE_ART_PREVIEW_MAX_WIDTH = 1000;

/**
 * 生成线稿图低清预览 URL（阿里云 OSS 图片处理参数）。
 * 已带处理参数或非远程地址时原样返回，避免重复拼接。
 */
export function toLineArtPreviewUri(uri: string) {
  if (!/^(https?:)?\/\//i.test(uri) || uri.includes('x-oss-process=')) {
    return uri;
  }

  return `${uri}${uri.includes('?') ? '&' : '?'}x-oss-process=image/resize,w_${LINE_ART_PREVIEW_MAX_WIDTH}`;
}

async function readLineArtBytes(uri: string) {
  if (/^(https?:)?\/\//i.test(uri)) {
    const response = await fetch(uri);

    if (!response.ok) {
      throw new Error(`line art request failed: ${response.status}`);
    }

    return new Uint8Array(await response.arrayBuffer());
  }

  return readFileBytes(uri);
}

export function resolveDiyLineArtInnerClip(uri?: string) {
  if (!uri) {
    return Promise.resolve(undefined);
  }

  const cached = clipCache.get(uri);
  if (cached) {
    return cached;
  }

  const pending = readLineArtBytes(uri)
    .then((bytes) => {
      const image = decodePngAlpha(bytes);
      return image ? detectDiyLineArtInnerClip(image) : undefined;
    })
    .catch(() => undefined);

  clipCache.set(uri, pending);
  return pending;
}
