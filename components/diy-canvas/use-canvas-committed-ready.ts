import { useEffect, useState } from 'react';

/** iOS SVG onLoad 早于主线程设置位图；所有节点齐备后等待两次原生帧交接。 */
export function useCanvasCommittedReady(ready: boolean, revision: string) {
  const [committed, setCommitted] = useState<string>();
  useEffect(() => {
    let cancelled = false;
    let frame: number;
    setCommitted(undefined);
    if (ready) {
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => { if (!cancelled) setCommitted(revision); });
      });
    }
    return () => { cancelled = true; if (frame !== undefined) cancelAnimationFrame(frame); };
  }, [ready, revision]);
  return ready && committed === revision;
}
