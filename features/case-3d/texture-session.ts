/**
 * 3D 纹理会话。
 *
 * 负责把远端、本地或 data URI 转换为 WebView 可读取、尺寸受控的临时 PNG，
 * 并在组件卸载时删除当前会话目录。共享图片缓存和模型缓存不在此处删除。
 */
import { Image } from 'expo-image';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ImageResult } from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';

import { case3dElapsedMs, case3dTrace } from '@/api';
import { getModelCacheReadAccessUri, resolveCachedDeviceAssetUri } from '@/features/app-cache/model-cache';
import { IS_WEB } from '@/utils/file-system';
import { withTimeoutFallback } from '@/utils/promise-timeout';

import { CASE_3D_DEFAULT_RENDER_QUALITY, CASE_3D_TEXTURE_MAX_SIDE_BY_QUALITY } from './config';
import type { Case3dRenderQuality } from './types';

/**
 * 单次下载、解码或缩放的最长等待时间，单位毫秒。
 * 超时即放弃该张纹理，避免坏图永久挂起预览；三张纹理各自独立计时，互不累加。
 */
const TEXTURE_OPERATION_TIMEOUT_MS = 20_000;
const activeSessionDirectories = new Set<string>();
let orphanCleanupPromise: Promise<void> | undefined;

/** expo-image 解码产物（ImageRef，可跨模块交给 ImageManipulator）。 */
type Case3dDecodedImage = Awaited<ReturnType<typeof Image.loadAsync>>;
/** ImageManipulator 渲染产物（ImageRef，可 saveAsync 落盘）。 */
type Case3dRenderedImage = Awaited<
  ReturnType<ReturnType<typeof ImageManipulator.manipulate>['renderAsync']>
>;

export type Case3dTextureInput = {
  backgroundTextureUri?: string;
  foregroundTextureUri?: string;
  ringTextureUri?: string;
};

export type Case3dTextureSession = Case3dTextureInput & {
  modelUri?: string;
  diagnostics: {
    totalMs: number;
    modelMs: number;
    texturesMs: number;
    textureMs: Partial<Record<'background' | 'foreground' | 'ring', number>>;
    parallel: boolean;
  };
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
 * 带超时的解码期降采样。
 *
 * expo-image 在 Android 走 Glide `centerInside().submit(w,h)`、iOS 走 SDWebImage
 * `imageThumbnailPixelSize`，都是**解码阶段**就按上限采样，不会先解出整张原图。
 * 失败或超时返回 null，由调用方回退到「先解码再缩放」的老路径。
 */
async function decodeDownsampledImage(sourceUri: string, maxSidePx: number) {
  return withTimeoutFallback(
    Image.loadAsync(sourceUri, { maxWidth: maxSidePx, maxHeight: maxSidePx }),
    TEXTURE_OPERATION_TIMEOUT_MS,
    null
  );
}

/**
 * 将单张业务图片转换为受控尺寸的 PNG，避免把原始大图直接交给 WebView 解码。
 * 这里的上限必须与 Runtime 的对应画质档保持一致。
 *
 * 处理顺序（M1 / S3）：
 * 1. 优先解码期降采样，避免同时持有「全量原图 + 缩放图」两份位图；
 * 2. 降采样不可用时回退为 manipulate(uri) 全量解码 + resize，功能不降级；
 * 3. Android 的 JPEG/JPG 无 Alpha 源图使用 WebP，透明图和 iOS 继续使用 PNG；
 * 4. 落盘用 moveAsync（同沙箱 rename），不再 copy + delete 多一次整张图片拷贝。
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

  const startedAt = Date.now();
  const resolveSourceStartedAt = Date.now();
  const sourceUri = await resolveTextureSource(uri, sessionDirectory, name);
  const resolveSourceMs = case3dElapsedMs(resolveSourceStartedAt);
  let decodeMs = 0;
  let renderMs = 0;
  let savePngMs = 0;
  let moveMs = 0;
  let decodedImage: Case3dDecodedImage | null = null;
  let sourceContext: ReturnType<typeof ImageManipulator.manipulate> | undefined;
  let resizedContext: ReturnType<typeof ImageManipulator.manipulate> | undefined;
  let sourceImage: Case3dRenderedImage | null = null;
  let outputImage: Case3dRenderedImage | null = null;
  let result: ImageResult | null = null;
  let usedDownsampledDecode = false;
  const sourceExtension = sourceUri.split(/[?#]/, 1)[0].split('.').pop()?.toLowerCase();
  // ImageRef 没有跨平台暴露 alpha 元数据；只有 JPEG/JPG 格式可安全证明无 Alpha。
  // PNG/WebP/未知格式一律保留 PNG，避免透明设计出现黑底或边缘污染。
  const outputFormat = Platform.OS === 'android' && (sourceExtension === 'jpg' || sourceExtension === 'jpeg')
    ? SaveFormat.WEBP
    : SaveFormat.PNG;

  try {
    const decodeStartedAt = Date.now();
    decodedImage = await decodeDownsampledImage(sourceUri, maxSidePx);
    decodeMs += case3dElapsedMs(decodeStartedAt);

    if (decodedImage) {
      // 已按上限解码，直接落画布尺寸即可，无需再叠一层 resize。
      usedDownsampledDecode = true;
      sourceContext = ImageManipulator.manipulate(decodedImage);
      const renderStartedAt = Date.now();
      outputImage = await withTimeoutFallback(
        sourceContext.renderAsync(),
        TEXTURE_OPERATION_TIMEOUT_MS,
        null
      );
      renderMs += case3dElapsedMs(renderStartedAt);
    }

    if (!outputImage && !usedDownsampledDecode) {
      // 回退路径：保留原有「全量解码 + 按需 resize」行为。
      sourceContext = ImageManipulator.manipulate(sourceUri);
      const fallbackDecodeStartedAt = Date.now();
      sourceImage = await withTimeoutFallback(
        sourceContext.renderAsync(),
        TEXTURE_OPERATION_TIMEOUT_MS,
        null
      );
      decodeMs += case3dElapsedMs(fallbackDecodeStartedAt);
      if (!sourceImage) {
        throw new Error(`texture decode failed: ${name}`);
      }

      outputImage = sourceImage;
      if (Math.max(sourceImage.width, sourceImage.height) > maxSidePx) {
        resizedContext = ImageManipulator.manipulate(sourceImage);
        resizedContext.resize(
          sourceImage.width >= sourceImage.height ? { width: maxSidePx } : { height: maxSidePx }
        );
        const resizeStartedAt = Date.now();
        outputImage = await withTimeoutFallback(
          resizedContext.renderAsync(),
          TEXTURE_OPERATION_TIMEOUT_MS,
          null
        );
        renderMs += case3dElapsedMs(resizeStartedAt);
      }
    }

    if (!outputImage) {
      throw new Error(`texture processing failed: ${name}`);
    }

    const saveStartedAt = Date.now();
    result = await withTimeoutFallback(
      outputImage.saveAsync({
        compress: outputFormat === SaveFormat.WEBP ? 0.88 : 0.92,
        format: outputFormat,
      }),
      TEXTURE_OPERATION_TIMEOUT_MS,
      null
    );
    savePngMs = case3dElapsedMs(saveStartedAt);
  } finally {
    if (outputImage && outputImage !== sourceImage) outputImage.release();
    sourceImage?.release();
    resizedContext?.release();
    sourceContext?.release();
    decodedImage?.release();
  }
  if (!result?.uri) {
    throw new Error(`texture processing failed: ${name}`);
  }

  const targetUri = `${sessionDirectory}${name}.${outputFormat}`;
  // saveAsync 产物位于应用缓存目录内，与目标同处一个沙箱，moveAsync 即 rename，
  // 不再为整张图片多一次 copyAsync 读写。
  const moveStartedAt = Date.now();
  await FileSystem.moveAsync({ from: result.uri, to: targetUri }).catch(async () => {
    // 极端情况下 rename 失败（跨卷等），回退到原有 copy + delete 语义，保证纹理可用。
    await FileSystem.copyAsync({ from: result.uri, to: targetUri });
    await FileSystem.deleteAsync(result.uri, { idempotent: true }).catch(() => undefined);
  });
  moveMs = case3dElapsedMs(moveStartedAt);

  case3dTrace('case-3d', '纹理完成', {
    name,
    sourceKind: /^data:/i.test(uri) ? 'data' : 'file',
    maxSidePx,
    outputWidth: result.width,
    outputHeight: result.height,
    decodePath: usedDownsampledDecode ? 'downsampled' : 'fallback',
    outputFormat,
    resolveSourceMs,
    decodeMs,
    renderMs,
    savePngMs,
    moveMs,
    durationMs: case3dElapsedMs(startedAt),
  });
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
    return {
      ...input,
      modelUri: await Promise.resolve(modelUri),
      diagnostics: { totalMs: 0, modelMs: 0, texturesMs: 0, textureMs: {}, parallel: true },
      dispose: async () => undefined,
    };
  }

  const cacheRoot = getModelCacheReadAccessUri();
  if (!cacheRoot) {
    throw new Error('3D texture cache unavailable');
  }
  const sessionDirectory = `${cacheRoot}case-3d-${safeSegment(requestId)}/`;
  activeSessionDirectories.add(sessionDirectory);
  void cleanupOrphanSessionDirectories(cacheRoot);
  const maxSidePx = CASE_3D_TEXTURE_MAX_SIDE_BY_QUALITY[renderQuality];
  const sessionStartedAt = Date.now();

  try {
    await ensureDirectory(sessionDirectory);
    const modelStartedAt = Date.now();
    const modelTask: Promise<{ uri: string | undefined; durationMs: number }> = Promise.resolve(modelUri).then(async (resolvedModelUri) => {
      // 缓存模型已位于 WebView 允许读取的根目录；只有根目录外的本地 Asset 需要复制。
      if (!resolvedModelUri?.startsWith('file://') || resolvedModelUri.startsWith(cacheRoot)) {
        return { uri: resolvedModelUri, durationMs: case3dElapsedMs(modelStartedAt) };
      }
      const extension = resolvedModelUri.split('?')[0]?.match(/\.[a-z0-9]+$/i)?.[0] ?? '.glb';
      const readableModelUri = `${sessionDirectory}model${extension}`;
      await FileSystem.copyAsync({ from: resolvedModelUri, to: readableModelUri });
      return { uri: readableModelUri, durationMs: case3dElapsedMs(modelStartedAt) };
    });
    // 模型 I/O 与纹理处理并行；三张纹理也并行准备，缩短双层设计首次打开时间。
    const texturesStartedAt = Date.now();
    const prepareTextureTimed = async (uri: string | undefined, name: 'background' | 'foreground' | 'ring') => {
      if (!uri) return { uri: undefined, durationMs: 0 };
      const startedAt = Date.now();
      return { uri: await prepareTexture(uri, sessionDirectory, name, maxSidePx), durationMs: case3dElapsedMs(startedAt) };
    };
    const textureTask = Promise.all([
      prepareTextureTimed(input.backgroundTextureUri, 'background'),
      prepareTextureTimed(input.foregroundTextureUri, 'foreground'),
      prepareTextureTimed(input.ringTextureUri, 'ring'),
    ]).then(([background, foreground, ring]) => ({
      backgroundTextureUri: background.uri,
      foregroundTextureUri: foreground.uri,
      ringTextureUri: ring.uri,
      textureMs: { background: background.durationMs, foreground: foreground.durationMs, ring: ring.durationMs },
    }));
    const [model, textures] = await Promise.all([modelTask, textureTask]);
    const { textureMs, ...textureUris } = textures;

    case3dTrace('case-3d', '纹理会话准备完成', {
      renderQuality,
      maxSidePx,
      hasBackground: Boolean(textureUris.backgroundTextureUri),
      hasForeground: Boolean(textureUris.foregroundTextureUri),
      hasRing: Boolean(textureUris.ringTextureUri),
      durationMs: case3dElapsedMs(sessionStartedAt),
      modelMs: model.durationMs,
      texturesMs: case3dElapsedMs(texturesStartedAt),
      textureMs,
      parallel: true,
    });

    return {
      modelUri: model.uri,
      ...textureUris,
      diagnostics: {
        totalMs: case3dElapsedMs(sessionStartedAt),
        modelMs: model.durationMs,
        texturesMs: case3dElapsedMs(texturesStartedAt),
        textureMs,
        parallel: true,
      },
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
