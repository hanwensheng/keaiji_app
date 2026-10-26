import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DiyElement } from '@/features/diy/document/types';

export type CanvasNodeStateChange = (key: string, instance: object, ready: boolean | null) => void;

/** URI 可共享，绘制节点不可共享。false 注册实例，null 仅注销该实例，晚到回调不能替换新实例。 */
export function updateCanvasNodeState(
  current: Record<string, { instance: object; ready: boolean }>, key: string, instance: object, ready: boolean | null,
) {
  const previous = current[key];
  if (ready === false) {
    if (previous?.instance === instance && !previous.ready) return current;
    return { ...current, [key]: { instance, ready: false } };
  }
  if (previous?.instance !== instance) return current;
  if (ready === null) {
    const next = { ...current };
    delete next[key];
    return next;
  }
  return previous.ready ? current : { ...current, [key]: { instance, ready: true } };
}

export function useCanvasNodeReadiness(requiredKeys: string[]) {
  const [states, setStates] = useState<Record<string, { instance: object; ready: boolean }>>({});
  const onNodeState = useCallback<CanvasNodeStateChange>((key, instance, ready) => {
    setStates(current => updateCanvasNodeState(current, key, instance, ready));
  }, []);
  return { ready: requiredKeys.every(key => states[key]?.ready), onNodeState };
}

/** 每次真正的节点挂载/换源持有独立实例；不要把 onLoadEnd 当作加载成功。 */
export function useCanvasNodeReporter(key?: string, onNodeState?: CanvasNodeStateChange) {
  const instance = useMemo(() => ({ key }), [key]);
  const active = useRef<object | null>(null);
  // Native Image/SVG callbacks may arrive before useLayoutEffect registers the
  // node (especially when the URI is already decoded by the platform cache).
  // Keep that callback for this exact render instance instead of dropping it.
  const currentInstance = useRef(instance);
  const readyBeforeRegistration = useRef(false);
  if (currentInstance.current !== instance) {
    currentInstance.current = instance;
    readyBeforeRegistration.current = false;
  }
  useLayoutEffect(() => {
    active.current = instance;
    if (key) {
      onNodeState?.(key, instance, false);
      if (readyBeforeRegistration.current) onNodeState?.(key, instance, true);
    }
    return () => {
      if (active.current === instance) active.current = null;
      if (key) onNodeState?.(key, instance, null);
    };
  }, [instance, key, onNodeState]);
  return useCallback(() => {
    if (currentInstance.current !== instance) return;
    readyBeforeRegistration.current = true;
    if (key && active.current === instance) onNodeState?.(key, instance, true);
  }, [instance, key, onNodeState]);
}

export function getCanvasImageNodeKey(element: DiyElement, uri?: string, revision = '') {
  return JSON.stringify(['image', element.scene, element.id, uri ?? null, revision]);
}

/** 图片只因换源/镜像重挂载而重新登记；描边样式有独立的就绪节点。 */
export function getSvgImageRevision(element: DiyElement, prefix: string) {
  return JSON.stringify([prefix, !!element.transform.flipX, !!element.transform.flipY]);
}

export function getCanvasOutlineNodeKey(element: DiyElement, uri?: string, prefix = 'main') {
  return JSON.stringify(['outline', prefix, element.scene, element.id, uri ?? null,
    element.type === 'cutout' ? [element.outlineColor, element.outlineWidth, element.contentMode,
      element.transform.width, element.transform.height] : []]);
}
