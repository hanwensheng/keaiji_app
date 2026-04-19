import { useSyncExternalStore } from 'react';

let appResetVersion = 0;
const appResetListeners = new Set<() => void>();

function subscribe(listener: () => void) {
  appResetListeners.add(listener);

  return () => {
    appResetListeners.delete(listener);
  };
}

function getSnapshot() {
  return appResetVersion;
}

/**
 * 触发一次全局界面重建。
 * 用于清空缓存后让导航树和页面内存态一起回到初始状态。
 */
export function triggerAppReset() {
  appResetVersion += 1;
  appResetListeners.forEach((listener) => listener());
}

/**
 * 订阅全局重建版本号。
 */
export function useAppResetSignal() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
