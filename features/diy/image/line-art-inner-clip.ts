import { readFileBytes } from '@/utils/file-system';
import { debugLog } from '@/api';

import {
  detectDiyLineArtInnerClipAsync,
  type DiyLineArtInnerClip,
} from './line-art-inner-clip-detection';
import { decodePngAlphaAsync } from './png-alpha-decoder';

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
  const startedAt = Date.now();
  if (/^(https?:)?\/\//i.test(uri)) {
    const response = await fetch(uri);

    if (!response.ok) {
      throw new Error(`line art request failed: ${response.status}`);
    }

    const bytes = new Uint8Array(await response.arrayBuffer());
    debugLog('DIY画布', '线稿资源读取完成', { durationMs: Date.now() - startedAt, byteLength: bytes.byteLength });
    return bytes;
  }

  const bytes = await readFileBytes(uri);
  debugLog('DIY画布', '线稿资源读取完成', { durationMs: Date.now() - startedAt, byteLength: bytes.byteLength });
  return bytes;
}

export function resolveDiyLineArtInnerClip(uri?: string, cacheKey = uri) {
  if (!uri) {
    return Promise.resolve(undefined);
  }

  const key = cacheKey ?? uri;
  const cached = clipCache.get(key);
  if (cached) {
    return cached;
  }

  const pending = readLineArtBytes(uri)
    .then(async (bytes) => {
      const image = await decodePngAlphaAsync(bytes, (stage, durationMs) => {
        debugLog('DIY画布', stage + '完成', { durationMs });
      });
      if (!image) return undefined;
      const startedAt = Date.now();
      const clip = await detectDiyLineArtInnerClipAsync(image);
      debugLog('DIY画布', '线稿内侧几何扫描完成', {
        durationMs: Date.now() - startedAt, resolved: Boolean(clip),
        width: image.width, height: image.height,
      });
      return clip;
    })
    .catch((error) => {
      debugLog('DIY画布', '线稿解析失败', { message: error instanceof Error ? error.message : String(error) }, 'warn');
      return undefined;
    });

  // 远程预热与随后落盘的本地 URI 属于同一资源，复用解析任务。
  clipCache.set(key, pending);
  return pending;
}
