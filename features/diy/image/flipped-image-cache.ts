import { FlipType, SaveFormat, manipulateAsync } from 'expo-image-manipulator';
import { adoptDiyCanvasVariantFile, getResolvedDiyCanvasVariant, resolveDiyCanvasImageSize, resolveDiyCanvasVariant } from './canvas-variant-cache';

// 仅供可见 SVG 编辑画布使用；高清印刷导出仍读取草稿原图并应用变换。
const FLIP_PREVIEW_MAX_EDGE = 1536;

export function getDiyFlippedImageVariantKey(uri: string, flipX: boolean, flipY: boolean) {
  return `${uri}\u0000${flipX ? 1 : 0}${flipY ? 1 : 0}`;
}

/** 重复切回已生成方向时，当前 render 即可读取同一 URI，无需等 effect/Promise 回写。 */
export function getResolvedDiyFlippedImageUri(uri: string, flipX: boolean, flipY: boolean) {
  return !flipX && !flipY ? uri
    : getResolvedDiyCanvasVariant(`flip:${getDiyFlippedImageVariantKey(uri, flipX, flipY)}`);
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

  const cacheKey = `flip:${getDiyFlippedImageVariantKey(uri, flipX, flipY)}`;
  return resolveDiyCanvasVariant(cacheKey, uri, async () => {
    const { width, height } = await resolveDiyCanvasImageSize(uri);
    const resize = Math.max(width, height) > FLIP_PREVIEW_MAX_EDGE
      ? [{ resize: width >= height ? { width: FLIP_PREVIEW_MAX_EDGE } : { height: FLIP_PREVIEW_MAX_EDGE } }]
      : [];
    const actions = [
      ...resize,
      ...(flipX ? [{ flip: FlipType.Horizontal }] : []),
      ...(flipY ? [{ flip: FlipType.Vertical }] : []),
    ];
    const result = await manipulateAsync(uri, actions, { compress: 1, format: SaveFormat.PNG });
    return adoptDiyCanvasVariantFile(result.uri);
  });
}
