import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';

export type SheetId = 'privacy-consent' | 'device-unsupported' | 'device-not-detected' | string;

type SheetQueueState = {
  current: SheetId | null;
  queue: SheetId[];
};

type Listener = () => void;

let state: SheetQueueState = { current: null, queue: [] };
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((l) => l());
}

function getSnapshot(): SheetQueueState {
  return state;
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * 请求显示一个 Sheet。如果当前没有 Sheet 显示，立即显示；否则加入队列。
 */
export function requestSheet(id: SheetId): void {
  if (state.current === id || state.queue.includes(id)) {
    return;
  }

  if (state.current === null) {
    state = { ...state, current: id };
  } else {
    state = { ...state, queue: [...state.queue, id] };
  }
  emit();
}

/**
 * 关闭当前 Sheet，自动显示队列中的下一个。
 */
export function dismissSheet(id?: SheetId): void {
  if (id !== undefined && state.current !== id) {
    state = { ...state, queue: state.queue.filter((i) => i !== id) };
    emit();
    return;
  }

  const [next, ...rest] = state.queue;
  state = { current: next ?? null, queue: rest };
  emit();
}

/**
 * 清空队列并关闭当前 Sheet。
 */
export function clearSheetQueue(): void {
  state = { current: null, queue: [] };
  emit();
}

/**
 * 检查当前是否有 Sheet 显示。
 */
export function hasActiveSheet(): boolean {
  return state.current !== null;
}

/**
 * 获取当前显示的 Sheet ID。
 */
export function getCurrentSheet(): SheetId | null {
  return state.current;
}

/**
 * Hook: 订阅当前 Sheet 状态。
 */
export function useSheetQueue() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const isVisible = useCallback(
    (id: SheetId) => snapshot.current === id,
    [snapshot]
  );

  const request = useCallback((id: SheetId) => {
    requestSheet(id);
  }, []);

  const dismiss = useCallback((id?: SheetId) => {
    dismissSheet(id);
  }, []);

  return {
    current: snapshot.current,
    queue: snapshot.queue,
    isVisible,
    request,
    dismiss,
    hasActiveSheet: snapshot.current !== null,
  };
}

/**
 * Hook: 管理单个 Sheet 的可见性。
 * 返回 visible 和 close 回调，当这个 Sheet 是当前活跃的时候 visible 为 true。
 */
export function useSheet(id: SheetId) {
  const { isVisible, dismiss } = useSheetQueue();
  const visible = isVisible(id);

  const close = useCallback(() => {
    dismiss(id);
  }, [dismiss, id]);

  return { visible, close };
}

/**
 * Hook: 带防抖的按钮点击锁。
 * 防止快速点击创建多个草稿。
 */
export function useButtonLock(lockDurationMs = 1000) {
  const lockedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isLocked = useCallback(() => lockedRef.current, []);

  const lock = useCallback(() => {
    if (lockedRef.current) return false;
    lockedRef.current = true;
    return true;
  }, []);

  const unlock = useCallback(() => {
    lockedRef.current = false;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const lockWithTimeout = useCallback(() => {
    if (!lock()) return false;
    timerRef.current = setTimeout(unlock, lockDurationMs);
    return true;
  }, [lock, lockDurationMs, unlock]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  return { isLocked, lock, unlock, lockWithTimeout };
}
