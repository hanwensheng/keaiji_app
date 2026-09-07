import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

import { resolveCachedDeviceAssetUri } from '@/features/app-cache/model-cache';
import { IS_WEB, deleteFileIfExists, readFileBase64 } from '@/utils/file-system';
import * as LegacyFileSystem from 'expo-file-system/legacy';

/**
 * WebView 3D 预览纹理所用的最长边上限。
 *
 * 用户印刷图为生产分辨率(线稿实际像素,通常 1000px+ 宽、2000px+ 高)。
 * 直接整张 base64 注入 WebView 作为纹理,会放大解码/显存压力,导致不同设备
 * 上"时好时坏"(解码失败或超 GL 纹理上限时贴图静默丢失)。3D 壳身预览本身
 * 不需要印刷级分辨率,最长边 2048 足够清晰;下单/工厂印刷仍走原始文件,不受影响。
 */
export const PREVIEW_TEXTURE_MAX_SIDE_PX = 2048;

const DIMENSION_PROBE_BYTES = 64 * 1024;
const TEXTURE_DOWNLOAD_TIMEOUT_MS = 10000;
const TEXTURE_PROCESS_TIMEOUT_MS = 20000;

function raceFallback<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      }
    );
  });
}

function readUInt32BE(value: string, offset: number) {
  return (
    ((value.charCodeAt(offset) & 0xff) << 24) |
    ((value.charCodeAt(offset + 1) & 0xff) << 16) |
    ((value.charCodeAt(offset + 2) & 0xff) << 8) |
    (value.charCodeAt(offset + 3) & 0xff)
  );
}

function readUInt16BE(value: string, offset: number) {
  return ((value.charCodeAt(offset) & 0xff) << 8) | (value.charCodeAt(offset + 1) & 0xff);
}

/** 仅解析文件头探测 PNG/JPEG 像素尺寸;避免把整张大图读成字符串。 */
function probeDimensionFromHeaderBytes(binary: string): { width: number; height: number } | null {
  if (
    binary.length >= 24 &&
    binary.charCodeAt(0) === 0x89 &&
    binary.charCodeAt(1) === 0x50 &&
    binary.charCodeAt(2) === 0x4e &&
    binary.charCodeAt(3) === 0x47
  ) {
    const width = readUInt32BE(binary, 16);
    const height = readUInt32BE(binary, 20);
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (
    binary.length >= 4 &&
    binary.charCodeAt(0) === 0xff &&
    binary.charCodeAt(1) === 0xd8
  ) {
    let offset = 2;
    while (offset + 9 < binary.length) {
      if (binary.charCodeAt(offset) !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = binary.charCodeAt(offset + 1);
      if (marker === 0xd8 || marker === 0xd9) {
        offset += 2;
        continue;
      }
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        const height = readUInt16BE(binary, offset + 5);
        const width = readUInt16BE(binary, offset + 7);
        return width > 0 && height > 0 ? { width, height } : null;
      }
      offset += 2 + readUInt16BE(binary, offset + 2);
    }
  }

  return null;
}

async function readHeaderProbeDimension(uri: string): Promise<{ width: number; height: number } | null> {
  try {
    const headerBase64 = await LegacyFileSystem.readAsStringAsync(uri, {
      encoding: LegacyFileSystem.EncodingType.Base64,
      position: 0,
      length: DIMENSION_PROBE_BYTES,
    });
    return probeDimensionFromHeaderBytes(atob(headerBase64));
  } catch {
    return null;
  }
}

async function resolveLocalTextureUri(uri: string) {
  if (!/^https?:\/\//i.test(uri)) {
    return uri;
  }

  // 远程纹理统一先落地本地缓存再处理;下载超时(弱网)返回 null,
  // 由调用方回退到"远程直连 data uri"旧路径,避免无限等待。
  const cachedUri = await raceFallback(
    resolveCachedDeviceAssetUri(uri, { strategy: 'cache-first', priority: 'high' }),
    TEXTURE_DOWNLOAD_TIMEOUT_MS,
    uri
  );

  return /^https?:\/\//i.test(cachedUri || '') ? null : (cachedUri ?? null);
}

async function resolveTextureDimension(uri: string) {
  const probed = await readHeaderProbeDimension(uri);
  if (probed) {
    return probed;
  }

  // 头部探测失败(webp/svg 等):用无损空操作换一次尺寸,不阻塞流程。
  // 空操作会生成一份临时 PNG,只用于取尺寸,取完即删,避免每次泄漏文件。
  try {
    const info = await raceFallback(
      manipulateAsync(uri, [], { compress: 1, format: SaveFormat.PNG }),
      TEXTURE_PROCESS_TIMEOUT_MS,
      null
    );
    if (info && info.uri && info.uri !== uri) {
      try {
        deleteFileIfExists(info.uri);
      } catch {}
    }
    if (info && info.width > 0 && info.height > 0) {
      return { width: info.width, height: info.height };
    }
  } catch {}

  return null;
}

/**
 * 把待注入 WebView 的纹理处理成"本地文件 + 最长边 ≤ PREVIEW_TEXTURE_MAX_SIDE_PX",
 * 并读取为 base64 data uri。Web 端与处理失败返回 null,由调用方走原始降级路径。
 */
export async function resolveBoundedPreviewTextureDataUri(
  uri: string,
  mimeType: string
): Promise<string | null> {
  if (IS_WEB || !uri || uri.startsWith('data:')) {
    return null;
  }

  const sourceUri = await resolveLocalTextureUri(uri);
  if (!sourceUri) {
    return null;
  }

  const tempUris: string[] = [];
  try {
    const dimension = await raceFallback(
      resolveTextureDimension(sourceUri),
      TEXTURE_PROCESS_TIMEOUT_MS,
      null
    );
    const maxSide = dimension ? Math.max(dimension.width, dimension.height) : 0;
    const needsResize = maxSide > PREVIEW_TEXTURE_MAX_SIDE_PX;
    let base64FileUri = sourceUri;
    let resized = false;

    if (needsResize && dimension) {
      const scale = PREVIEW_TEXTURE_MAX_SIDE_PX / maxSide;
      const nextWidth = Math.max(1, Math.round(dimension.width * scale));
      const nextHeight = Math.max(1, Math.round(dimension.height * scale));
      // 缩放同样设时限:超时则回退用原文件 base64(大但仍可用),保证整条纹理链有界。
      const result = await raceFallback(
        manipulateAsync(
          sourceUri,
          [{ resize: { width: nextWidth, height: nextHeight } }],
          { compress: 1, format: SaveFormat.PNG }
        ),
        TEXTURE_PROCESS_TIMEOUT_MS,
        null
      );
      if (result && result.uri) {
        base64FileUri = result.uri;
        tempUris.push(result.uri);
        resized = true;
      }
    }

    const base64 = await readFileBase64(base64FileUri);
    return `data:${resized ? 'image/png' : mimeType};base64,${base64}`;
  } catch {
    return null;
  } finally {
    for (const tempUri of tempUris) {
      try {
        if (tempUri !== sourceUri) {
          deleteFileIfExists(tempUri);
        }
      } catch {}
    }
  }
}
