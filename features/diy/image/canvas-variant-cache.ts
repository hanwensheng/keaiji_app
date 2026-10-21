import { Image } from 'react-native';
import { deleteFileIfExists, IS_WEB } from '@/utils/file-system';
import { prepareDiyCanvasVariantFiles } from './canvas-variant-files';
export { adoptDiyCanvasVariantFile } from './canvas-variant-files';

const tasks = new Map<string, Promise<string>>();
const resolved = new Map<string, string>();
// 当前方向始终保留；额外复用最近使用的 6 个历史方向，覆盖两张图的全部翻转组合。
export const DIY_MAX_REUSABLE_FLIP_VARIANTS = 6;
const sizes = new Map<string, Promise<{ width: number; height: number }>>();
const files = new Set<string>();
// 变体可能继续派生预览或轮廓图，按来源链保留，不能只比较最终 PNG。
const sources = new Map<string, string>();
type VariantOwner = { sources: Set<string>; flipKeys?: Set<string> };
const owners = new Map<symbol, VariantOwner | null>();
// 删除失败仍保留记录；定时最多补试三次，之后随下次会话清理重试。
const failedDeletions = new Map<string, number>();
let deletionRetryTimer: ReturnType<typeof setTimeout> | undefined;
const DELETION_RETRY_DELAYS = [1000, 5000, 30000];
let queue: Promise<void> = Promise.resolve();
let generation = 0;
let cleanupScheduled = false;

function scheduleCleanup() {
  if (cleanupScheduled) return;
  cleanupScheduled = true;
  void Promise.resolve().then(() => {
    cleanupScheduled = false;
    // 导出、首页交接和素材落盘的短事务仍持有整个会话，不能删其处理中间图。
    if ([...owners.values()].some(owner => owner === null)) return;
    if (!owners.size) {
      generation++;
      tasks.clear();
      resolved.clear();
      sources.clear();
      sizes.clear();
      new Set([...files, ...failedDeletions.keys()]).forEach(deleteDiyCanvasVariant);
      files.clear();
      return;
    }
    const retainedUris = new Set([...owners.values()].flatMap(owner => owner ? [...owner.sources] : []));
    const unrestrictedSources = new Set([...owners.values()].flatMap(owner =>
      owner && !owner.flipKeys ? [...owner.sources] : []));
    const requestedFlipKeys = new Set([...owners.values()].flatMap(owner => owner?.flipKeys ? [...owner.flipKeys] : []));
    // 只保留仍有素材引用、已经生成成功的历史方向；排队中的废弃任务仍按原规则取消。
    // resolved 的翻转条目按使用顺序排列，超额时连同其预览/轮廓派生链一起回收。
    const reusableFlipKeys = new Set([...resolved.keys()].filter(key => {
      const source = sources.get(key);
      return key.startsWith('flip:') && source && retainedUris.has(source) &&
        !unrestrictedSources.has(source) && !requestedFlipKeys.has(key);
    }).slice(-DIY_MAX_REUSABLE_FLIP_VARIANTS));
    const retainedKeys = new Set<string>();
    let changed = true;
    while (changed) {
      changed = false;
      sources.forEach((uri, key) => {
        if (!retainedUris.has(uri) || retainedKeys.has(key)) return;
        // 在用版本取所有画布的并集，历史版本按预算保留；旧式租约保护完整派生链。
        if (key.startsWith('flip:') && !unrestrictedSources.has(uri) &&
          !requestedFlipKeys.has(key) && !reusableFlipKeys.has(key)) return;
        retainedKeys.add(key);
        const output = resolved.get(key);
        if (output) retainedUris.add(output);
        changed = true;
      });
    }
    sources.forEach((_uri, key) => {
      if (retainedKeys.has(key)) return;
      // 排队任务通过 Promise 身份识别失效；已经开始的 native 任务仍必须排空。
      tasks.delete(key);
      resolved.delete(key);
      sources.delete(key);
    });
    new Set([...files, ...failedDeletions.keys()]).forEach(uri => {
      if (retainedUris.has(uri)) return;
      deleteDiyCanvasVariant(uri);
      files.delete(uri);
    });
    sizes.forEach((_size, uri) => { if (!retainedUris.has(uri)) sizes.delete(uri); });
  });
}

/** 仅删除本模块生成的本地 PNG；原图、模板与 web URI 从不归缓存所有。 */
export function deleteDiyCanvasVariant(uri: string) {
  sizes.delete(uri);
  if (IS_WEB || !uri.startsWith('file://')) return;
  try {
    deleteFileIfExists(uri);
    failedDeletions.delete(uri);
    if (!failedDeletions.size && deletionRetryTimer) {
      clearTimeout(deletionRetryTimer);
      deletionRetryTimer = undefined;
    }
  } catch (error) {
    const attempts = (failedDeletions.get(uri) ?? 0) + 1;
    failedDeletions.set(uri, attempts);
    console.warn('DIY 清理画布临时变体失败', error);
    if (!deletionRetryTimer && attempts <= DELETION_RETRY_DELAYS.length) {
      deletionRetryTimer = setTimeout(() => {
        deletionRetryTimer = undefined;
        // 重算租约后补试，不能删掉已被其他画布重新引用的文件。
        scheduleCleanup();
      }, DELETION_RETRY_DELAYS[attempts - 1]);
    }
  }
}

/**
 * 总览、精调可按实际来源持有变体，移除素材后不必等退出整个工作区才回收。
 * 不传来源用于截图/落盘等短事务，继续保护完整会话；原图与持久预览从不删除。
 * 实际翻转 key 保护在用方向；其余已完成方向按最近使用预算复用。
 * 省略该参数保留来源的全部版本，兼容短事务调用。
 * 延至微任务确认，兼容 React effect 重放及同帧画布切换；后台/失焦不删在用文件。
 * 原生任务无法取消，代次使其晚到结果失效；队列仍等待它结束，不能并行解码。
 */
export function retainDiyCanvasVariants(sourceUris?: readonly string[], flipVariantKeys?: readonly string[]) {
  // 清理失败不阻断画布挂载；生成新图前还会重试，且不会发布未接管文件。
  try { prepareDiyCanvasVariantFiles(); } catch (error) { console.warn('DIY 准备画布缓存目录失败', error); }
  // 每个持有者使用独立集合，即使来源相同也不能互相释放。
  const token = Symbol();
  owners.set(token, sourceUris ? { sources: new Set(sourceUris),
    flipKeys: flipVariantKeys ? new Set(flipVariantKeys) : undefined } : null);
  scheduleCleanup();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    owners.delete(token);
    scheduleCleanup();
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
  const uri = resolved.get(key);
  if (uri && key.startsWith('flip:')) {
    resolved.delete(key);
    resolved.set(key, uri);
  }
  return uri;
}

/** 普通预览与翻转共用唯一原生队列；相同变体共享任务，失败不阻塞后续请求。 */
export function resolveDiyCanvasVariant(key: string, sourceUri: string, create: () => Promise<string>) {
  const cached = tasks.get(key);
  if (cached) {
    getResolvedDiyCanvasVariant(key);
    return cached;
  }
  const expectedGeneration = generation;
  const promise = queue.then(async () => {
    if (generation !== expectedGeneration || tasks.get(key) !== promise) throw new Error('画布变体会话已结束');
    const uri = await create();
    if (generation !== expectedGeneration || tasks.get(key) !== promise) {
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
  sources.set(key, sourceUri);
  queue = promise.then(() => undefined, () => undefined);
  return promise;
}
