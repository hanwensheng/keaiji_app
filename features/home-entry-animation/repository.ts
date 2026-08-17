import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'home.device-recognition-animation.open-count.v1';
const LEGACY_STORAGE_KEYS = [
  'home.device-recognition-animation.v2',
  'home.device-recognition-animation.v1',
];
const NEW_INSTALL_SHOW_LIMIT = 1;

type StoredAnimationState = {
  openCount: number;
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
      !Number.isFinite(parsed.openCount)
    ) {
      return null;
    }

    return {
      openCount: Math.max(0, Math.floor(parsed.openCount)),
    };
  } catch {
    return null;
  }
}

async function resolveLaunchDecision() {
  const storedState = parseStoredState(await AsyncStorage.getItem(STORAGE_KEY));
  const nextOpenCount = (storedState?.openCount ?? 0) + 1;
  const shouldShow = nextOpenCount <= NEW_INSTALL_SHOW_LIMIT;
  const nextState = {
    openCount: nextOpenCount,
  } satisfies StoredAnimationState;

  if (shouldShow) {
    pendingShownState = nextState;
  } else {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
  }

  return shouldShow;
}

/**
 * 每个 App 进程只计算一次；展示成功前持续返回同一决定，避免临时重挂载提前消费。
 */
export async function shouldShowDeviceRecognitionAnimationThisLaunch() {
  if (launchAnimationConsumed) {
    return false;
  }

  if (!launchDecisionTask) {
    launchDecisionTask = resolveLaunchDecision().catch(() => false);
  }

  return launchDecisionTask;
}

/**
 * 动画真实渲染后再提交展示记录。
 * iOS 资源偶发加载失败时不能提前消耗次数，否则用户没看到动画但缓存已记为看过。
 */
export async function commitDeviceRecognitionAnimationShownThisLaunch() {
  launchAnimationConsumed = true;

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
