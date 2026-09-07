/**
 * 让异步操作在给定时间内必定 settle:
 * - 超时未完成 → resolve fallback;
 * - promise 失败 → resolve fallback;
 * 适用于"模型 URL 解析 / 纹理下载与处理"这类弱网或无反馈等待的兜底,
 * 避免调用方无限 loading。多个 3D 预览组件共用同一实现。
 */
export function withTimeoutFallback<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallback: T
): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      }
    );
  });
}
