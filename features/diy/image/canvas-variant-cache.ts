import { Image } from 'react-native';
import { deleteFileIfExists, IS_WEB } from '@/utils/file-system';

const tasks = new Map<string, Promise<string>>();
const resolved = new Map<string, string>();
const sizes = new Map<string, Promise<{ width: number; height: number }>>();
const files = new Set<string>();
let queue: Promise<void> = Promise.resolve();
let generation = 0;
let owners = 0;

/** 仅删除本模块生成的本地 PNG；原图、模板与 web URI 从不归缓存所有。 */
export function deleteDiyCanvasVariant(uri: string) {
  sizes.delete(uri);
  if (IS_WEB || !uri.startsWith('file://')) return;
  try { deleteFileIfExists(uri); }
  catch (error) { console.warn('DIY 清理画布临时变体失败', error); }
}

/**
 * 总览、精调和隐藏画布共享会话。最后一个宿主卸载才清理，避免互相删图。
 * 延至微任务确认，兼容 React effect 重放及同帧画布切换；后台/失焦不删在用文件。
 * 原生任务无法取消，代次使其晚到结果失效；队列仍等待它结束，不能并行解码。
 */
export function retainDiyCanvasVariants() {
  owners++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    owners--;
    const expectedGeneration = generation;
    void Promise.resolve().then(() => {
      if (owners || generation !== expectedGeneration) return;
      generation++;
      tasks.clear();
      resolved.clear();
      sizes.clear();
      files.forEach(deleteDiyCanvasVariant);
      files.clear();
    });
  };
}

/** 尺寸只在当前会话内复用；失败可重试，旧失败不能删除新会话缓存。 */
export function resolveDiyCanvasImageSize(uri: string) {
  const cached = sizes.get(uri);
  if (cached) return cached;
  const promise = new Promise<{ width: number; height: number }>((resolve, reject) => {
    Image.getSize(uri, (width, height) => {
      if (width <= 0 || height <= 0) reject(new Error('图片尺寸无效'));
      else resolve({ width, height });
    }, reject);
  }).catch((error) => {
    if (sizes.get(uri) === promise) sizes.delete(uri);
    throw error;
  });
  sizes.set(uri, promise);
  return promise;
}

export function getResolvedDiyCanvasVariant(key: string) {
  return resolved.get(key);
}

/** 普通预览与翻转共用唯一原生队列；相同变体共享任务，失败不阻塞后续请求。 */
export function resolveDiyCanvasVariant(key: string, sourceUri: string, create: () => Promise<string>) {
  const cached = tasks.get(key);
  if (cached) return cached;
  const expectedGeneration = generation;
  const promise = queue.then(async () => {
    if (generation !== expectedGeneration) throw new Error('画布变体会话已结束');
    const uri = await create();
    if (generation !== expectedGeneration) {
      if (uri !== sourceUri) deleteDiyCanvasVariant(uri);
      throw new Error('画布变体会话已结束');
    }
    if (uri !== sourceUri) files.add(uri);
    resolved.set(key, uri);
    return uri;
  }).catch((error) => {
    if (tasks.get(key) === promise) tasks.delete(key);
    throw error;
  });
  tasks.set(key, promise);
  queue = promise.then(() => undefined, () => undefined);
  return promise;
}
