/**
 * 画布、导入、保存和导出共享的素材读取租约。
 * 导出快照只保存 URI；删除素材若立即删文件，原生截图可能读到缺失文件。
 * 删除流程等待计数归零，导出完成后 finally 释放租约。
 */
const activeLeases = new Map<string, number>();
const releaseWaiters = new Map<string, Array<() => void>>();
const releaseListeners = new Set<() => void>();

/** 画布、导入、排队保存与导出共享文件所有权；回收不能等待长期画布租约。 */
export function isDiyAssetLeased(uri: string) { return activeLeases.has(uri); }

export function subscribeDiyAssetRelease(listener: () => void) {
  releaseListeners.add(listener);
  return () => { releaseListeners.delete(listener); };
}

/** 为一组导出输入建立租约；返回幂等释放函数，避免 finally 重复减计数。 */
export function acquireDiyExportAssetLease(uris: Iterable<string | undefined>) {
  const keys = [...new Set([...uris].filter((uri): uri is string => Boolean(uri)))];
  keys.forEach((uri) => activeLeases.set(uri, (activeLeases.get(uri) ?? 0) + 1));
  let released = false;
  return () => {
    if (released) return;
    released = true;
    let didRelease = false;
    keys.forEach((uri) => {
      const next = (activeLeases.get(uri) ?? 1) - 1;
      if (next > 0) {
        activeLeases.set(uri, next);
        return;
      }
      activeLeases.delete(uri);
      didRelease = true;
      releaseWaiters.get(uri)?.splice(0).forEach((resolve) => resolve());
      releaseWaiters.delete(uri);
    });
    if (didRelease) releaseListeners.forEach(listener => listener());
  };
}

/** 删除素材前等待正在读取它的导出任务结束；没有租约时立即完成。 */
export function waitForDiyExportAssetLeases(uris: Iterable<string | undefined>) {
  const pending = [...new Set([...uris].filter((uri): uri is string => Boolean(uri)))].filter(
    (uri) => (activeLeases.get(uri) ?? 0) > 0,
  );
  if (pending.length === 0) return Promise.resolve();
  return Promise.all(pending.map((uri) => new Promise<void>((resolve) => {
    const waiters = releaseWaiters.get(uri) ?? [];
    waiters.push(resolve);
    releaseWaiters.set(uri, waiters);
  }))).then(() => undefined);
}
