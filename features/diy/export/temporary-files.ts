import { Directory, File, Paths } from 'expo-file-system';
import { IS_WEB } from '@/utils/file-system';

const ROOT_NAME = 'diy-export-temporary-v1';
const SESSION_NAME = /^session-[0-9a-z]+-[0-9a-z]+$/;
type Runtime = { session: string; sequence: number; recovered: boolean };
// 热更新仍有预览/保存任务持有文件；只有新 JS 进程才能清理旧会话。
const runtimeGlobal = globalThis as typeof globalThis & { __keaijiDiyExportFilesV1?: Runtime };

function prepare() {
  const runtime = runtimeGlobal.__keaijiDiyExportFilesV1 ??= {
    session: `session-${Date.now().toString(36)}-${Math.random().toString(36).slice(2) || '0'}`,
    sequence: 0, recovered: false,
  };
  const root = new Directory(Paths.cache, ROOT_NAME);
  root.create({ intermediates: true, idempotent: true });
  if (!runtime.recovered) {
    let complete = true;
    for (const entry of root.list()) {
      if (!(entry instanceof Directory) || !SESSION_NAME.test(entry.name) || entry.name === runtime.session) continue;
      try { entry.delete(); }
      catch (error) { complete = false; console.warn('DIY 清理上次导出临时目录失败', error); }
    }
    runtime.recovered = complete;
  }
  const directory = new Directory(root, runtime.session);
  directory.create({ intermediates: true, idempotent: true });
  return { runtime, directory };
}

/** 只认本模块生成的文件；持久成图、相册与其他缓存不属于此清理边界。 */
export function isDiyTemporaryExportFile(uri: string) {
  if (IS_WEB) return false;
  const prefix = `${Paths.cache.uri.replace(/\/$/, '')}/${ROOT_NAME}/`;
  return uri.startsWith(prefix) && /^session-[0-9a-z]+-[0-9a-z]+\/export-[0-9]+\.png$/.test(uri.slice(prefix.length));
}

/** 仅接收 captureRef / ImageManipulator 本次新生成的输出，调用方负责失败时释放源。
 * iOS view-shot 返回绝对路径，Android 返回 file URI；统一由 File 处理并返回 file URI。
 * 保存必须先复制到草稿目录，禁止把本临时路径作为持久化失败的回退。 */
export function adoptDiyTemporaryExportFile(uri: string) {
  if (IS_WEB) return uri;
  const { directory, runtime } = prepare();
  const file = new File(uri.startsWith('/') ? `file://${uri}` : uri);
  const target = new File(directory, `export-${++runtime.sequence}.png`);
  file.move(target);
  return target.uri;
}

/** 仅供原生生成边界释放本次结果；不能用于草稿/相册等任意输入。
 * view-shot 的 releaseCapture 在 Android 只删缓存根文件，不能释放缩图或私有目录。 */
export function discardDiyGeneratedExportFile(uri: string) {
  if (IS_WEB || !(uri.startsWith('file://') || uri.startsWith('/'))) return;
  try { const file = new File(uri.startsWith('/') ? `file://${uri}` : uri); if (file.exists) file.delete(); }
  catch (error) { console.warn('DIY 释放新生成导出图失败', error); }
}

/** 幂等释放；删除失败保留在私有会话目录，供下次进程进入导出时回收。 */
export function releaseDiyTemporaryExportFiles(uris: (string | undefined)[]) {
  if (IS_WEB) return;
  for (const uri of new Set(uris)) {
    if (!uri || !isDiyTemporaryExportFile(uri)) continue;
    discardDiyGeneratedExportFile(uri);
  }
}
