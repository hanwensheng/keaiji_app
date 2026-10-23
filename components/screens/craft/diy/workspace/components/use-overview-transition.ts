import { useEffect, useRef, useState } from 'react';

/** 占位至少保留 480ms，画布/字体连续就绪 120ms 后直接移除，避免短闪和叠化。 */
export function useOverviewTransition(ready: boolean) {
  const shownAt = useRef(Date.now());
  const [hidden, setHidden] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => { if (!cancelled) setShowRecovery(true); }, 160);
    return () => { cancelled = true; clearTimeout(timer); };
  }, []);
  useEffect(() => {
    let disposed = false;
    if (!ready) {
      shownAt.current = Date.now();
      setHidden(false);
    }
    if (!ready) return;
    const timer = setTimeout(() => { if (!disposed) setHidden(true); }, Math.max(120, 480 - (Date.now() - shownAt.current)));
    return () => { disposed = true; clearTimeout(timer); };
  }, [ready]);
  // 就绪失效的这一帧也必须立即盖住画布，不等待 effect 更新 hidden。
  return { hidden: ready && hidden, showRecovery: !hidden && showRecovery };
}
