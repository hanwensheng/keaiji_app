import { getAccessToken, unwrapApiResult } from '@/api';
import { userApi } from '@/api/modules';
import type { AppUserFindVO } from '@/api/modules/openapi-types';
import { readRemoteNumber, readRemoteString } from '@/utils/remote-data';

let remaining = 0;
let hasRecharged = false;
let purchased = false;
let syncedToken: string | null = null;
let requestGeneration = 0;
let inFlightSync: Promise<number> | null = null;
const listeners = new Set<() => void>();

function notifyCutoutCountListeners() {
  listeners.forEach((listener) => listener());
}

export const getCutoutCount = () => remaining;
export const getHasCutoutRecharged = () => hasRecharged;
export const isCutoutSessionSynced = () => Boolean(syncedToken && syncedToken === getAccessToken());

export function subscribeCutoutCount(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resetCutoutSession() {
  const prevRemaining = remaining;
  const prevHasRecharged = hasRecharged;
  const prevSyncedToken = syncedToken;
  requestGeneration += 1;
  inFlightSync = null;
  syncedToken = null;
  remaining = 0;
  hasRecharged = false;
  purchased = false;
  if (prevRemaining !== 0 || prevHasRecharged || prevSyncedToken !== null) {
    notifyCutoutCountListeners();
  }
}

export async function syncCutoutCount(options?: { force?: boolean }): Promise<number> {
  const token = getAccessToken();
  if (!token) {
    resetCutoutSession();
    return 0;
  }

  if (typeof userApi?.find !== 'function') {
    return remaining;
  }

  if (!options?.force && syncedToken === token) {
    return remaining;
  }

  if (inFlightSync) {
    return inFlightSync;
  }

  const generation = requestGeneration;
  const task = (async () => {
    try {
      const result = await userApi.find({ allowBusinessError: true });
      const payload = unwrapApiResult<AppUserFindVO>(result, { allowEmpty: true });

      if (generation !== requestGeneration || getAccessToken() !== token) {
        return remaining;
      }

      let changed = false;
      if (syncedToken !== token) {
        syncedToken = token;
        changed = true;
      }

      if (payload && typeof payload === 'object') {
        const record = payload as Record<string, unknown>;

        if ('remainingCount' in record) {
          const rawCount = record.remainingCount;
          let nextRemaining: number | undefined;

          if (rawCount === null || (typeof rawCount === 'string' && rawCount.trim() === '')) {
            nextRemaining = 0;
          } else {
            const parsed = readRemoteNumber(record, ['remainingCount']);
            if (parsed !== undefined) {
              nextRemaining = Math.max(0, Math.floor(parsed));
            }
          }

          if (nextRemaining !== undefined && nextRemaining !== remaining) {
            remaining = nextRemaining;
            changed = true;
          }
        }

        if ('rechargeCount' in record || 'rechargeTime' in record) {
          const parsedRechargeCount = readRemoteNumber(record, ['rechargeCount']);
          const rechargeTime = readRemoteString(record, ['rechargeTime']);
          const nextHasRecharged =
            (parsedRechargeCount !== undefined && parsedRechargeCount > 0) ||
            Boolean(rechargeTime);
          if (nextHasRecharged !== hasRecharged) {
            hasRecharged = nextHasRecharged;
            changed = true;
          }
        }
      }

      if (changed) {
        notifyCutoutCountListeners();
      }
    } catch {
      // 查询失败时保留当前内存态次数，不抛出未捕获异常。
    }

    return remaining;
  })().finally(() => {
    if (inFlightSync === task) {
      inFlightSync = null;
    }
  });

  inFlightSync = task;
  return task;
}

export function markCutoutPurchaseReturned() {
  purchased = true;
}

export function simulateCutoutPurchase(count: number) {
  requestGeneration += 1;
  inFlightSync = null;
  remaining += count;
  hasRecharged = true;
  purchased = true;
  notifyCutoutCountListeners();
}

export function consumeCutoutPurchaseReturn() {
  const result = purchased;
  purchased = false;
  return result;
}

export function consumeCutoutCount() {
  requestGeneration += 1;
  inFlightSync = null;
  remaining = Math.max(0, remaining - 1);
  notifyCutoutCountListeners();
}
