import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { adoptDiyCanvasVariantFile, deleteDiyCanvasVariant, getResolvedDiyCanvasVariant, resolveDiyCanvasImageSize, resolveDiyCanvasVariant } from './canvas-variant-cache';

// Android SVG 依赖位图缓存；单张超大解码图可能无法进入缓存，反复加载/重绘。
// 编辑/总览使用 1536 长边的受控 PNG，避免超大图片阻塞 SVG 位图解码；
// iOS 与 Android 编辑器都使用受控预览图；草稿原图仍保留，高清导出不使用该 URI。
export const DIY_CANVAS_PREVIEW_MAX_EDGE = 1536;

/** 二次进入直接复用已完成变体，不先挂原图再异步换 URI。 */
export function getResolvedDiyCanvasPreviewUri(uri: string) {
  return getResolvedDiyCanvasVariant(`preview:${uri}`);
}

export function resolveDiyCanvasPreviewUri(uri: string): Promise<string> {
  return resolveDiyCanvasVariant(`preview:${uri}`, uri, async () => {
    const { width, height } = await resolveDiyCanvasImageSize(uri);
    if (Math.max(width, height) <= DIY_CANVAS_PREVIEW_MAX_EDGE) return uri;
    const result = await manipulateAsync(uri, [{ resize: width >= height
      ? { width: DIY_CANVAS_PREVIEW_MAX_EDGE } : { height: DIY_CANVAS_PREVIEW_MAX_EDGE } }],
    { compress: 1, format: SaveFormat.PNG });
    const previewUri = adoptDiyCanvasVariantFile(result.uri);
    // SVG Android 首帧只读解码缓存；提前读取预览尺寸，让受控位图完成解码后再挂载。
    try {
      await resolveDiyCanvasImageSize(previewUri);
      return previewUri;
    } catch (error) {
      // 编码已完成但预解码失败，也必须释放生成文件。
      deleteDiyCanvasVariant(previewUri);
      throw error;
    }
  });
}
