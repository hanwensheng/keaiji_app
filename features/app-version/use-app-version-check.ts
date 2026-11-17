import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { checkAppVersion } from './repository';
import type { AppVersionCheckResult } from './types';

/** 每次启动及从后台回到前台检查，只展示更高版本的强制更新。 */
export function useAppVersionCheck(enabled: boolean) {
  const [update, setUpdate] = useState<AppVersionCheckResult | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let checking = false;
    let previousState = AppState.currentState;

    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        const result = await checkAppVersion({ silent: true });
        if (active) setUpdate(result.hasUpdate && result.updateType === 2 ? result : null);
      } catch {
        // 自动检查失败不打断启动；已有的强制更新提示继续保留。
      } finally {
        checking = false;
      }
    };

    void check();
    const subscription = AppState.addEventListener('change', (nextState) => {
      const resumed = previousState === 'background' && nextState === 'active';
      // iOS 回前台可能经过 inactive，保留 background 直到 active。
      if (nextState !== 'inactive' || previousState !== 'background') previousState = nextState;
      if (resumed) void check();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [enabled]);

  return update;
}
