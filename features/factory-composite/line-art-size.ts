import * as FileSystem from 'expo-file-system/legacy';
import { Image } from 'react-native';

import { debugLog } from '@/api';
import {
  refreshCachedModelUri,
  resolveCachedDeviceAssetUri,
} from '@/features/app-cache/model-cache';

export type LineArtPixelSize = {
  width: number;
  height: number;
};

// 手机壳宽约 100mm ≈ 3.94 英寸,300 DPI 印刷标准对应的最小宽度。
// 低于该值说明线稿图不是生产级分辨率(旧缓存/缩略图/接口资源不足),
// 触发强制刷新重试并告警,避免用低清旧图定导出尺寸。
const MIN_LINE_ART_WIDTH_PX = 1000;

// 解析 PNG 尺寸只需文件头 24 字节;先做小范围探测,避免把多 MB 线稿图
// 整份读成 base64 字符串(内存峰值约为文件体积的 2.5 倍以上)。
// JPEG 段结构可能深入文件(如超大 EXIF),不适用于探测,仍整份读取。
const IMAGE_HEADER_PROBE_BYTES = 64 * 1024;

function readUInt32BE(bytes: string, offset: number) {
  return (
    ((bytes.charCodeAt(offset) & 0xff) << 24) |
    ((bytes.charCodeAt(offset + 1) & 0xff) << 16) |
    ((bytes.charCodeAt(offset + 2) & 0xff) << 8) |
    (bytes.charCodeAt(offset + 3) & 0xff)
  );
}

function readUInt16BE(bytes: string, offset: number) {
  return ((bytes.charCodeAt(offset) & 0xff) << 8) | (bytes.charCodeAt(offset + 1) & 0xff);
}

/**
 * 从 base64 编码的文件字节中解析 PNG/JPEG 像素尺寸。
 * 只解析文件头,不依赖 RN Image(其内部 Fresco 会按路径缓存解码结果,
 * 同名文件被覆盖后仍可能读到旧尺寸)。
 */
function parseImageSizeFromBytes(bytes: string): LineArtPixelSize | null {
  // PNG:8 字节签名 + IHDR 块,宽高为第 16/20 字节起的大端整数。
  if (bytes.length >= 24 && bytes.charCodeAt(0) === 0x89 && bytes.charCodeAt(1) === 0x50) {
    const width = readUInt32BE(bytes, 16);
    const height = readUInt32BE(bytes, 20);

    return width > 0 && height > 0 ? { width, height } : null;
  }

  // JPEG:遍历段头,SOF0/1/2 等帧段内偏移 5/7 字节为高/宽。
  if (bytes.length >= 4 && bytes.charCodeAt(0) === 0xff && bytes.charCodeAt(1) === 0xd8) {
    let offset = 2;

    while (offset + 9 < bytes.length) {
      if (bytes.charCodeAt(offset) !== 0xff) {
        offset += 1;
        continue;
      }

      const marker = bytes.charCodeAt(offset + 1);

      if (marker === 0xd8 || marker === 0xd9) {
        offset += 2;
        continue;
      }

      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        const height = readUInt16BE(bytes, offset + 5);
        const width = readUInt16BE(bytes, offset + 7);

        return width > 0 && height > 0 ? { width, height } : null;
      }

      offset += 2 + readUInt16BE(bytes, offset + 2);
    }
  }

  return null;
}

function parseImageSizeFromBase64(base64: string): LineArtPixelSize | null {
  try {
    return parseImageSizeFromBytes(atob(base64));
  } catch {
    return null;
  }
}

async function readImageSize(uri: string): Promise<LineArtPixelSize | null> {
  if (uri.startsWith('file://')) {
    try {
      const probeBase64 = await FileSystem.readAsStringAsync(uri, {
        encoding: 'base64',
        position: 0,
        length: IMAGE_HEADER_PROBE_BYTES,
      });
      const probeBytes = atob(probeBase64);
      const isPng =
        probeBytes.length >= 24 && probeBytes.charCodeAt(0) === 0x89 && probeBytes.charCodeAt(1) === 0x50;

      if (isPng) {
        const size = parseImageSizeFromBytes(probeBytes);

        if (size) {
          return size;
        }
      } else {
        // 非 PNG(JPEG 等):段结构可能深入文件,退化为整份读取。
        const size = parseImageSizeFromBase64(
          await FileSystem.readAsStringAsync(uri, { encoding: 'base64' })
        );

        if (size) {
          return size;
        }
      }
    } catch {
      // 读取失败时回退到 Image.getSize。
    }
  }

  return new Promise<LineArtPixelSize | null>((resolve) => {
    Image.getSize(
      uri,
      (width, height) => {
        if (width > 0 && height > 0) {
          resolve({ width, height });
        } else {
          resolve(null);
        }
      },
      () => resolve(null)
    );
  });
}

/**
 * 读取线稿图实际像素尺寸(接口 `modelDrawImg` → `caseLineImageUri`)。
 *
 * 快路径优先复用模型缓存;若读到的尺寸低于 300 DPI 下限(疑似命中换图前的
 * 旧缓存),强制刷新重新下载后再读一次。最终仍不达标则按接口实际尺寸返回并
 * 告警(导出分辨率 = 线稿图实际像素,不放大)。全部失败返回 null,
 * 调用方应回退到屏幕级导出,不阻塞用户流程。
 */
export async function resolveLineArtPixelSize(
  lineImageUri?: string | null
): Promise<LineArtPixelSize | null> {
  if (!lineImageUri) {
    return null;
  }

  try {
    const fastUri = await resolveCachedDeviceAssetUri(lineImageUri, {
      strategy: 'fast',
      priority: 'high',
    });
    const cachedSize = await readImageSize(fastUri);

    if (cachedSize && cachedSize.width >= MIN_LINE_ART_WIDTH_PX) {
      debugLog('factory-composite', 'line art size (cached)', {
        width: cachedSize.width,
        height: cachedSize.height,
        uri: lineImageUri,
      });
      return cachedSize;
    }

    // 尺寸过小:可能缓存了换图前的旧线稿,强制重新下载后再读一次。
    const freshUri = await refreshCachedModelUri(lineImageUri, 'high', 'image');
    const freshSize = await readImageSize(freshUri);

    if (freshSize && freshSize.width >= MIN_LINE_ART_WIDTH_PX) {
      debugLog('factory-composite', 'line art size (refreshed)', {
        width: freshSize.width,
        height: freshSize.height,
        uri: lineImageUri,
      });
      return freshSize;
    }

    if (freshSize) {
      debugLog(
        'factory-composite',
        'line art below print dpi, export follows actual pixels',
        {
          width: freshSize.width,
          height: freshSize.height,
          uri: lineImageUri,
        },
        'warn'
      );
      return freshSize;
    }

    // 刷新失败时回退快路径结果(可能仍为旧缓存,但至少不阻塞导出)。
    return cachedSize;
  } catch {
    return null;
  }
}
