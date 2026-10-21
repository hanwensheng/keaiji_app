import { Directory, File, Paths } from 'expo-file-system';
import { deleteFileIfExists, IS_WEB } from '@/utils/file-system';

// 只管理此命名空间；不得扫描 ImageManipulator、相册、草稿或公共缓存目录。
const ROOT_NAME = 'diy-canvas-variants-v1';
const SESSION_NAME = /^session-[0-9a-z]+-[0-9a-z]+$/;
type Runtime = { session: string; recovered: boolean; sequence: number };
// Fast Refresh 仍是同一 JS 进程，旧画布/原生任务可能在用文件，不能当作强杀重启。
const runtimeGlobal = globalThis as typeof globalThis & { __keaijiDiyCanvasFilesV1?: Runtime };

/** 首次进入画布时回收上次 JS 进程留下的私有目录；失败留待下次进入/生成时重试。 */
export function prepareDiyCanvasVariantFiles() {
  if (IS_WEB) return undefined;
  const runtime = runtimeGlobal.__keaijiDiyCanvasFilesV1 ??= {
    session: `session-${Date.now().toString(36)}-${Math.random().toString(36).slice(2) || '0'}`,
    recovered: false, sequence: 0,
  };
  const root = new Directory(Paths.cache, ROOT_NAME);
  root.create({ intermediates: true, idempotent: true });
  if (!runtime.recovered) {
    let complete = true;
    // list 失败不标记完成；目录名和类型双重约束，未知文件保留。
    for (const entry of root.list()) {
      if (!(entry instanceof Directory) || !SESSION_NAME.test(entry.name) || entry.name === runtime.session) continue;
      try {
        entry.delete();
      } catch (error) {
        complete = false;
        console.warn('DIY 清理上次画布会话目录失败', error);
      }
    }
    runtime.recovered = complete;
  }
  const directory = new Directory(root, runtime.session);
  directory.create({ intermediates: true, idempotent: true });
  return { directory, runtime };
}

/**
 * 原生编码结果立即移入 DIY 私有缓存，再进行预解码/发布；同缓存移动不再复制整张 PNG。
 * 仅接受原生新生成的缓存文件，调用方不得传原图或草稿持久预览。
 * 强杀发生在原生返回至移动之前仍可能留下系统临时图，该窗口不以跨目录扫描处理。
 */
export function adoptDiyCanvasVariantFile(uri: string) {
  if (IS_WEB) return uri;
  const cachePrefix = `${Paths.cache.uri.replace(/\/$/, '')}/`;
  if (!uri.startsWith(cachePrefix) || /(?:^|\/)\.\.(?:\/|$)/.test(uri)) {
    throw new Error('画布派生图不在原生缓存目录');
  }
  try {
    const prepared = prepareDiyCanvasVariantFiles()!;
    const file = new File(uri);
    const target = new File(prepared.directory, `variant-${++prepared.runtime.sequence}.png`);
    file.move(target);
    return target.uri;
  } catch (error) {
    // 迁入失败不发布不可追踪的 URI，保留既有失败回退；清理失败不得掩盖原异常。
    try { deleteFileIfExists(uri); } catch (cleanupError) { console.warn('DIY 清理未接管派生图失败', cleanupError); }
    throw error;
  }
}
