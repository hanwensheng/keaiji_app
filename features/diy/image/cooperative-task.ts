/** 分片处理每片约 8ms 后让出宏任务；微任务无法释放触摸队列。 */
export async function runCooperativeTask<T>(task: Generator<void, T, void>): Promise<T> {
  let startedAt = Date.now();
  for (;;) {
    const next = task.next();
    if (next.done) return next.value;
    if (Date.now() - startedAt >= 8) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      startedAt = Date.now();
    }
  }
}
