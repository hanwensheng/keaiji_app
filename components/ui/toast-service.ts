type ToastPayload = {
  message: string;
  duration?: number;
};

type ToastListener = (payload: ToastPayload) => void;

const DEFAULT_DEDUPE_MS = 900;

const listeners = new Set<ToastListener>();
let pendingPayload: ToastPayload | null = null;
let lastToast:
  | {
      message: string;
      shownAt: number;
    }
  | undefined;

/**
 * 全局弱提醒入口。
 * 让接口拦截器和页面内提示都走同一个黑色 Toast，避免系统 Toast 与自定义 Toast 同时出现。
 */
export function showGlobalToast(message: string, options?: { duration?: number; dedupeMs?: number }) {
  const nextMessage = message.trim();

  if (!nextMessage) {
    return;
  }

  const now = Date.now();
  const dedupeMs = options?.dedupeMs ?? DEFAULT_DEDUPE_MS;

  if (lastToast?.message === nextMessage && now - lastToast.shownAt < dedupeMs) {
    return;
  }

  lastToast = {
    message: nextMessage,
    shownAt: now,
  };

  const payload: ToastPayload = {
    message: nextMessage,
    duration: options?.duration,
  };

  if (listeners.size === 0) {
    pendingPayload = payload;
    return;
  }

  listeners.forEach((listener) => listener(payload));
}

export function subscribeGlobalToast(listener: ToastListener) {
  listeners.add(listener);

  if (pendingPayload) {
    listener(pendingPayload);
    pendingPayload = null;
  }

  return () => {
    listeners.delete(listener);
  };
}
