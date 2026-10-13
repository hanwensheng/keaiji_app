import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { Image } from 'react-native';

// Android SVG 依赖位图缓存；单张超大解码图可能无法进入缓存，反复加载/重绘。
// 可见编辑/总览长边 1024，PNG 保留 Alpha；草稿原图与高清导出不使用此派生 URI。
export const DIY_CANVAS_PREVIEW_MAX_EDGE = 1024;
const previews = new Map<string, Promise<string>>();
const resolvedPreviews = new Map<string, string>();
let queue = Promise.resolve();

/** 二次进入直接复用已完成变体，不先挂原图再异步换 URI。 */
export function getResolvedDiyCanvasPreviewUri(uri: string) {
  return resolvedPreviews.get(uri);
}

export function resolveDiyCanvasPreviewUri(uri: string): Promise<string> {
  const cached = previews.get(uri);
  if (cached) return cached;
  const promise = queue.then(async () => {
    const { width, height } = await new Promise<{ width: number; height: number }>((resolve, reject) => {
      Image.getSize(uri, (width, height) => resolve({ width, height }), reject);
    });
    if (width <= 0 || height <= 0) throw new Error('图片尺寸无效');
    if (Math.max(width, height) <= DIY_CANVAS_PREVIEW_MAX_EDGE) return uri;
    const result = await manipulateAsync(uri, [{ resize: width >= height
      ? { width: DIY_CANVAS_PREVIEW_MAX_EDGE } : { height: DIY_CANVAS_PREVIEW_MAX_EDGE } }],
    { compress: 1, format: SaveFormat.PNG });
    // SVG Android 首帧只读解码缓存；提前读取预览尺寸，让受控位图完成解码后再挂载。
    await new Promise<void>((resolve, reject) => {
      Image.getSize(result.uri, () => resolve(), reject);
    });
    return result.uri;
  }).then((preview) => {
    resolvedPreviews.set(uri, preview);
    return preview;
  }).catch((error) => { previews.delete(uri); throw error; });
  previews.set(uri, promise);
  // 原生解码串行，避免同一批素材生成时放大瞬时内存；失败不阻塞后续任务。
  queue = promise.then(() => undefined, () => undefined);
  return promise;
}
