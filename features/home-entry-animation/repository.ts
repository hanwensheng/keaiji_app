import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';

import { getCurrentAppVersionDisplay } from '@/features/app-version';

const STORAGE_KEY = 'home.device-recognition-animation.v1';
const NEW_INSTALL_SHOW_LIMIT = 3;
const INSTALL_UPDATE_THRESHOLD_MS = 60 * 1000;

type StoredAnimationState = {
  openCount: number;
  lastShownVersion: string;
};

let launchDecisionTask: Promise<boolean> | null = null;
let launchAnimationConsumed = false;

function parseStoredState(raw: string | null): StoredAnimationState | null {
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<StoredAnimationState>;

    if (
      typeof parsed.openCount !== 'number' ||
      !Number.isFinite(parsed.openCount) ||
      typeof parsed.lastShownVersion !== 'string'
    ) {
      return null;
    }

    return {
      openCount: Math.max(0, Math.floor(parsed.openCount)),
      lastShownVersion: parsed.lastShownVersion,
    };
  } catch {
    return null;
  }
}

async function isExistingInstallationReceivingUpdate() {
  try {
    const [installedAt, updatedAt] = await Promise.all([
      Application.getInstallationTimeAsync(),
      Application.getLastUpdateTimeAsync(),
    ]);

    return updatedAt.getTime() - installedAt.getTime() > INSTALL_UPDATE_THRESHOLD_MS;
  } catch {
    return false;
  }
}

async function resolveLaunchDecision() {
  const currentVersion = getCurrentAppVersionDisplay();
  const storedState = parseStoredState(await AsyncStorage.getItem(STORAGE_KEY));

  if (!storedState) {
    const isExistingInstall = await isExistingInstallationReceivingUpdate();
    const initialOpenCount = isExistingInstall ? NEW_INSTALL_SHOW_LIMIT + 1 : 1;

    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        openCount: initialOpenCount,
        lastShownVersion: currentVersion,
      } satisfies StoredAnimationState)
    );
    return true;
  }

  const nextOpenCount = storedState.openCount + 1;
  const isVersionFirstOpen = storedState.lastShownVersion !== currentVersion;
  const shouldShow = nextOpenCount <= NEW_INSTALL_SHOW_LIMIT || isVersionFirstOpen;

  await AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      openCount: nextOpenCount,
      lastShownVersion: shouldShow ? currentVersion : storedState.lastShownVersion,
    } satisfies StoredAnimationState)
  );

  return shouldShow;
}

/**
 * 每个 App 进程只计算一次，避免首页重新聚焦或组件重挂载重复计数。
 */
export async function shouldShowDeviceRecognitionAnimationThisLaunch() {
  if (launchAnimationConsumed) {
    return false;
  }

  if (!launchDecisionTask) {
    launchDecisionTask = resolveLaunchDecision().catch(() => false);
  }

  const shouldShow = await launchDecisionTask;

  if (!shouldShow || launchAnimationConsumed) {
    return false;
  }

  launchAnimationConsumed = true;
  return true;
}

/**
 * 清空“本次启动是否展示”的内存判定。
 * 关于页恢复首次进入状态时会清 AsyncStorage，但模块级 Promise 不会自动重建。
 */
export function resetDeviceRecognitionAnimationLaunchDecision() {
  launchDecisionTask = null;
  launchAnimationConsumed = false;
}
