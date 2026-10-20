import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated } from 'react-native';

/** 保持整张占位直到画布完成，再移除；没有可靠贴图时不立即闪出 loading 文案。 */
export function useOverviewTransition(ready: boolean) {
  const opacity = useRef(new Animated.Value(ready ? 0 : 1)).current;
  const [hidden, setHidden] = useState(ready);
  const [showRecovery, setShowRecovery] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let disposed = false;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (!disposed) setReduceMotion(value); }).catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { disposed = true; subscription.remove(); };
  }, []);
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    opacity.stopAnimation();
    setShowRecovery(false);
    if (!ready) {
      setHidden(false);
      opacity.setValue(1);
      timer = setTimeout(() => { if (!disposed) setShowRecovery(true); }, 160);
    } else {
      Animated.timing(opacity, { toValue: 0, duration: reduceMotion ? 0 : 180, useNativeDriver: true })
        .start(({ finished }) => { if (finished && !disposed) setHidden(true); });
    }
    return () => { disposed = true; if (timer) clearTimeout(timer); opacity.stopAnimation(); };
  }, [opacity, ready, reduceMotion]);
  return { hidden, opacity, showRecovery };
}
