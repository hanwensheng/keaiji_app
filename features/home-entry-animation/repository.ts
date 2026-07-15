import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';

import { getCurrentAppVersionDisplay } from '@/features/app-version';

const STORAGE_KEY = 'home.device-recognition-animation.v2';
const LEGACY_STORAGE_KEYS = ['home.device-recognition-animation.v1'];
const NEW_INSTALL_SHOW_LIMIT = 3;
const INSTALL_UPDATE_THRESHOLD_MS = 60 * 1000;
const CURRENT_BEHAVIOR_REVISION = 6;

type StoredAnimationState = {
  openCount: number;
  lastShownVersion: string;
  behaviorRevision: number;
};

let launchDecisionTask: Promise<boolean> | null = null;
let launchAnimationConsumed = false;
let pendingShownState: StoredAnimationState | null = null;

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
      behaviorRevision:
        typeof parsed.behaviorRevision === 'number' && Number.isFinite(parsed.behaviorRevision)
          ? Math.max(0, Math.floor(parsed.behaviorRevision))
          : 0,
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

    pendingShownState = {
      openCount: initialOpenCount,
      lastShownVersion: currentVersion,
      behaviorRevision: CURRENT_BEHAVIOR_REVISION,
    };
    return true;
  }

  const nextOpenCount = storedState.openCount + 1;
  const isVersionFirstOpen = storedState.lastShownVersion !== currentVersion;
  const isBehaviorRevisionFirstOpen = storedState.behaviorRevision !== CURRENT_BEHAVIOR_REVISION;
  const shouldShow =
    nextOpenCount <= NEW_INSTALL_SHOW_LIMIT ||
    isVersionFirstOpen ||
    isBehaviorRevisionFirstOpen;
  const nextState = {
    openCount: nextOpenCount,
    lastShownVersion: shouldShow ? currentVersion : storedState.lastShownVersion,
    behaviorRevision: shouldShow
      ? CURRENT_BEHAVIOR_REVISION
      : storedState.behaviorRevision,
  } satisfies StoredAnimationState;

  if (shouldShow) {
    pendingShownState = nextState;
  } else {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
  }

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
 * 动画真实渲染后再提交展示记录。
 * iOS 资源偶发加载失败时不能提前消耗次数，否则用户没看到动画但缓存已记为看过。
 */
export async function commitDeviceRecognitionAnimationShownThisLaunch() {
  if (!pendingShownState) {
    return;
  }

  const nextState = pendingShownState;
  pendingShownState = null;
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
}

/**
 * 清空“本次启动是否展示”的内存判定。
 * 关于页恢复首次进入状态时会清 AsyncStorage，但模块级 Promise 不会自动重建。
 */
export function resetDeviceRecognitionAnimationLaunchDecision() {
  launchDecisionTask = null;
  launchAnimationConsumed = false;
  pendingShownState = null;
}

/**
 * 清除首页识别动画的持久化计数和本次启动判定。
 */
export async function clearDeviceRecognitionAnimationCache() {
  await AsyncStorage.multiRemove([STORAGE_KEY, ...LEGACY_STORAGE_KEYS]);
  resetDeviceRecognitionAnimationLaunchDecision();
}
