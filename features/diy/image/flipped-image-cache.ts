import { FlipType, SaveFormat, manipulateAsync } from 'expo-image-manipulator';
import { Image } from 'react-native';

const flippedImagePromiseCache = new Map<string, Promise<string>>();
const imageSizePromiseCache = new Map<string, Promise<{ width: number; height: number }>>();
// 仅供可见 SVG 编辑画布使用；高清印刷导出仍读取草稿原图并应用变换。
const FLIP_PREVIEW_MAX_EDGE = 1536;
// 避免快速横/竖切换同时解码多张原图；失败不能阻断后续任务。
let flipTaskQueue: Promise<void> = Promise.resolve();

function resolveImageSize(uri: string) {
  const cached = imageSizePromiseCache.get(uri);
  if (cached) return cached;
  const promise = new Promise<{ width: number; height: number }>((resolve, reject) => {
    Image.getSize(uri, (width, height) => resolve({ width, height }), reject);
  }).catch((error) => {
    imageSizePromiseCache.delete(uri);
    throw error;
  });
  imageSizePromiseCache.set(uri, promise);
  return promise;
}

export function getDiyFlippedImageVariantKey(uri: string, flipX: boolean, flipY: boolean) {
  return `${uri}\u0000${flipX ? 1 : 0}${flipY ? 1 : 0}`;
}

/**
 * SVG 负缩放图片存在刷新兼容问题，因此按需烘焙翻转；编辑预览限制长边，
 * 先缩小再翻转/编码 PNG，避免全尺寸 PNG 编码与多份原图并行解码。
 * PNG 保留透明通道，不覆盖原素材，不用于高清导出。相同变体共享进行中任务。
 */
export function resolveDiyFlippedImageUri(uri: string, flipX: boolean, flipY: boolean) {
  if (!uri || (!flipX && !flipY)) {
    return Promise.resolve(uri);
  }

  const cacheKey = getDiyFlippedImageVariantKey(uri, flipX, flipY);
  const cachedPromise = flippedImagePromiseCache.get(cacheKey);
  if (cachedPromise) {
    return cachedPromise;
  }

  const promise = flipTaskQueue.then(async () => {
    const { width, height } = await resolveImageSize(uri);
    const resize = Math.max(width, height) > FLIP_PREVIEW_MAX_EDGE
      ? [{ resize: width >= height ? { width: FLIP_PREVIEW_MAX_EDGE } : { height: FLIP_PREVIEW_MAX_EDGE } }]
      : [];
    const actions = [
      ...resize,
      ...(flipX ? [{ flip: FlipType.Horizontal }] : []),
      ...(flipY ? [{ flip: FlipType.Vertical }] : []),
    ];
    const result = await manipulateAsync(uri, actions, { compress: 1, format: SaveFormat.PNG });
    return result.uri;
  })
    .catch((error) => {
      flippedImagePromiseCache.delete(cacheKey);
      throw error;
    });

  flippedImagePromiseCache.set(cacheKey, promise);
  flipTaskQueue = promise.then(() => undefined, () => undefined);
  return promise;
}
