import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { adoptDiyCanvasVariantFile, deleteDiyCanvasVariant, getResolvedDiyCanvasVariant, resolveDiyCanvasImageSize, resolveDiyCanvasVariant } from './canvas-variant-cache';

// Android SVG 依赖位图缓存；单张超大解码图可能无法进入缓存，反复加载/重绘。
// 可见编辑/总览长边 1024，PNG 保留 Alpha；草稿原图与高清导出不使用此派生 URI。
export const DIY_CANVAS_PREVIEW_MAX_EDGE = 1024;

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
