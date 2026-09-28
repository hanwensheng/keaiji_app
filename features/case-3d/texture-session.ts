/**
 * 3D 纹理会话。
 *
 * 负责把远端、本地或 data URI 转换为 WebView 可读取、尺寸受控的临时 PNG，
 * 并在组件卸载时删除当前会话目录。共享图片缓存和模型缓存不在此处删除。
 */
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ImageResult } from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';

import { getModelCacheReadAccessUri, resolveCachedDeviceAssetUri } from '@/features/app-cache/model-cache';
import { IS_WEB } from '@/utils/file-system';
import { withTimeoutFallback } from '@/utils/promise-timeout';

import { CASE_3D_DEFAULT_RENDER_QUALITY, CASE_3D_TEXTURE_MAX_SIDE_BY_QUALITY } from './config';
import type { Case3dRenderQuality } from './types';

/** 单次下载、解码或缩放的最长等待时间，避免坏图永久挂起预览。 */
const TEXTURE_OPERATION_TIMEOUT_MS = 20_000;
const activeSessionDirectories = new Set<string>();
let orphanCleanupPromise: Promise<void> | undefined;

export type Case3dTextureInput = {
  backgroundTextureUri?: string;
  foregroundTextureUri?: string;
  ringTextureUri?: string;
};

export type Case3dTextureSession = Case3dTextureInput & {
  modelUri?: string;
  dispose: () => Promise<void>;
};

/** 将 requestId 转换为安全目录名，防止路径字符进入缓存路径。 */
function safeSegment(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_');
}

/** 幂等创建当前预览的独立临时目录。 */
async function ensureDirectory(uri: string) {
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(uri, { intermediates: true });
  }
}

/** 仅清理上一次 JS 进程异常退出后遗留的会话目录，不触碰当前进程仍在使用的目录。 */
function cleanupOrphanSessionDirectories(cacheRoot: string) {
  if (!orphanCleanupPromise) {
    orphanCleanupPromise = FileSystem.readDirectoryAsync(cacheRoot)
      .then(async (names) => {
        const orphanUris = names
          .filter((name) => /^case-3d-[a-zA-Z0-9_-]+$/.test(name))
          .map((name) => `${cacheRoot}${name}/`)
          .filter((uri) => !activeSessionDirectories.has(uri));
        await Promise.all(
          orphanUris.map((uri) =>
            FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined)
          )
        );
      })
      .catch(() => undefined);
  }
  return orphanCleanupPromise;
}

/** 将历史调用方传入的 Base64 图片落盘，避免继续内联进 WebView HTML。 */
async function materializeDataUri(uri: string, targetUri: string) {
  const match = uri.match(/^data:[^;,]+;base64,(.+)$/s);
  if (!match?.[1]) {
    throw new Error('unsupported data texture');
  }
  await FileSystem.writeAsStringAsync(targetUri, match[1], {
    encoding: FileSystem.EncodingType.Base64,
  });
  return targetUri;
}

/** 将远端、本地或 data URI 统一转换为当前会话可读取的本地文件。 */
async function resolveTextureSource(uri: string, sessionDirectory: string, name: string) {
  if (uri.startsWith('data:')) {
    return materializeDataUri(uri, `${sessionDirectory}${name}-source.png`);
  }

  const cachedUri = await withTimeoutFallback(
    resolveCachedDeviceAssetUri(uri, { strategy: 'cache-first', priority: 'high' }),
    TEXTURE_OPERATION_TIMEOUT_MS,
    ''
  );
  if (!cachedUri || /^https?:\/\//i.test(cachedUri)) {
    throw new Error(`texture download failed: ${name}`);
  }
  return cachedUri;
}

/**
 * 将单张业务图片转换为受控尺寸的 PNG，避免把原始大图直接交给 WebView 解码。
 * 这里的上限必须与 Runtime 的对应画质档保持一致。
 */
async function prepareTexture(
  uri: string | undefined,
  sessionDirectory: string,
  name: string,
  maxSidePx: number
) {
  if (!uri) {
    return undefined;
  }

  const sourceUri = await resolveTextureSource(uri, sessionDirectory, name);
  const sourceContext = ImageManipulator.manipulate(sourceUri);
  let resizedContext: ReturnType<typeof ImageManipulator.manipulate> | undefined;
  let sourceImage: Awaited<ReturnType<typeof sourceContext.renderAsync>> | null = null;
  let outputImage: Awaited<ReturnType<typeof sourceContext.renderAsync>> | null = null;
  let result: ImageResult | null = null;
  try {
    sourceImage = await withTimeoutFallback(
      sourceContext.renderAsync(),
      TEXTURE_OPERATION_TIMEOUT_MS,
      null
    );
    if (!sourceImage) {
      throw new Error(`texture decode failed: ${name}`);
    }

    outputImage = sourceImage;
    if (Math.max(sourceImage.width, sourceImage.height) > maxSidePx) {
      resizedContext = ImageManipulator.manipulate(sourceImage);
      resizedContext.resize(
        sourceImage.width >= sourceImage.height ? { width: maxSidePx } : { height: maxSidePx }
      );
      outputImage = await withTimeoutFallback(
        resizedContext.renderAsync(),
        TEXTURE_OPERATION_TIMEOUT_MS,
        null
      );
    }
    if (!outputImage) {
      throw new Error(`texture resize failed: ${name}`);
    }
    result = await withTimeoutFallback(
      outputImage.saveAsync({ compress: 0.92, format: SaveFormat.PNG }),
      TEXTURE_OPERATION_TIMEOUT_MS,
      null
    );
  } finally {
    if (outputImage && outputImage !== sourceImage) outputImage.release();
    sourceImage?.release();
    resizedContext?.release();
    sourceContext.release();
  }
  if (!result?.uri) {
    throw new Error(`texture processing failed: ${name}`);
  }

  const targetUri = `${sessionDirectory}${name}.png`;
  await FileSystem.copyAsync({ from: result.uri, to: targetUri });
  await FileSystem.deleteAsync(result.uri, { idempotent: true }).catch(() => undefined);
  return targetUri;
}

/**
 * 为一次预览创建独立的模型/纹理文件会话；调用方卸载时必须执行 dispose 删除派生文件。
 */
export async function createCase3dTextureSession(
  requestId: string,
  input: Case3dTextureInput,
  modelUri?: string | Promise<string | undefined>,
  renderQuality: Case3dRenderQuality = CASE_3D_DEFAULT_RENDER_QUALITY
): Promise<Case3dTextureSession> {
  if (IS_WEB) {
    return { ...input, modelUri: await Promise.resolve(modelUri), dispose: async () => undefined };
  }

  const cacheRoot = getModelCacheReadAccessUri();
  if (!cacheRoot) {
    throw new Error('3D texture cache unavailable');
  }
  const sessionDirectory = `${cacheRoot}case-3d-${safeSegment(requestId)}/`;
  activeSessionDirectories.add(sessionDirectory);
  void cleanupOrphanSessionDirectories(cacheRoot);
  const maxSidePx = CASE_3D_TEXTURE_MAX_SIDE_BY_QUALITY[renderQuality];

  try {
    await ensureDirectory(sessionDirectory);
    const modelTask = Promise.resolve(modelUri).then(async (resolvedModelUri) => {
      // 缓存模型已位于 WebView 允许读取的根目录；只有根目录外的本地 Asset 需要复制。
      if (!resolvedModelUri?.startsWith('file://') || resolvedModelUri.startsWith(cacheRoot)) {
        return resolvedModelUri;
      }
      const extension = resolvedModelUri.split('?')[0]?.match(/\.[a-z0-9]+$/i)?.[0] ?? '.glb';
      const readableModelUri = `${sessionDirectory}model${extension}`;
      await FileSystem.copyAsync({ from: resolvedModelUri, to: readableModelUri });
      return readableModelUri;
    });
    // 模型 I/O 与纹理处理并行；三张大图串行解码，避免低内存设备同时持有多份原图。
    const textureTask = (async () => {
      const backgroundTextureUri = await prepareTexture(
        input.backgroundTextureUri,
        sessionDirectory,
        'background',
        maxSidePx
      );
      const foregroundTextureUri = await prepareTexture(
        input.foregroundTextureUri,
        sessionDirectory,
        'foreground',
        maxSidePx
      );
      const ringTextureUri = await prepareTexture(
        input.ringTextureUri,
        sessionDirectory,
        'ring',
        maxSidePx
      );
      return { backgroundTextureUri, foregroundTextureUri, ringTextureUri };
    })();
    const [readableModelUri, textures] = await Promise.all([modelTask, textureTask]);

    return {
      modelUri: readableModelUri,
      ...textures,
      dispose: async () => {
        activeSessionDirectories.delete(sessionDirectory);
        await FileSystem.deleteAsync(sessionDirectory, { idempotent: true }).catch(() => undefined);
      },
    };
  } catch (error) {
    activeSessionDirectories.delete(sessionDirectory);
    await FileSystem.deleteAsync(sessionDirectory, { idempotent: true }).catch(() => undefined);
    throw error;
  }
}
