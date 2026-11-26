// 临时 UI 演示状态；支付接口接入后由服务端权益替代。
let remaining = 0;
let purchased = false;
const listeners = new Set<() => void>();
export const getCutoutCount = () => remaining;
export function subscribeCutoutCount(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function simulateCutoutPurchase(count: number) { remaining += count; purchased = true; listeners.forEach((listener) => listener()); }
export function consumeCutoutPurchaseReturn() { const result = purchased; purchased = false; return result; }
export function consumeCutoutCount() { remaining = Math.max(0, remaining - 1); listeners.forEach((listener) => listener()); }
