import { AppState, Platform } from 'react-native';
import type {
  AuthResultPayload,
  ExpoWechatModuleEvents,
  PayOptions,
  PayResultPayload,
} from 'expo-wechat';

import { debugLog } from '@/api';
import { readRemoteNumber, readRemoteString } from '@/utils/remote-data';

type WechatEventName = 'onAuthResult' | 'onPayResult';
type WechatEventWaitTask<T> = {
  promise: Promise<T>;
  dispose: () => void;
};
type RemovableSubscription = {
  remove: () => void;
};
type WechatSdk = {
  isRegistered: boolean;
  addListener: (
    eventName: WechatEventName,
    listener: (payload: AuthResultPayload | PayResultPayload) => void
  ) => { remove: () => void };
  registerApp: (appId: string, universalLink: string) => Promise<boolean>;
  isWXAppInstalled: () => Promise<boolean>;
  sendAuthRequest: (scope: string, state: string) => Promise<boolean>;
  pay: (options: PayOptions) => Promise<boolean>;
};

const WECHAT_AUTH_TIMEOUT_MS = 120000;
const WECHAT_PAY_TIMEOUT_MS = 180000;
const WECHAT_PAY_LAUNCH_TIMEOUT_MS = 2500;
const WECHAT_PAY_RETURN_GRACE_MS = 5000;
const WECHAT_RESULT_OK = 0;
const WECHAT_RESULT_SENT_FAILED = -3;
const WECHAT_RESULT_USER_CANCEL = -2;
const WECHAT_RESULT_AUTH_DENIED = -4;
const WECHAT_RESULT_UNSUPPORTED = -5;
const WECHAT_SIMULATION_ALLOWED = __DEV__;
const WECHAT_DEBUG_AUTH_CODE = process.env.EXPO_PUBLIC_WECHAT_DEBUG_CODE?.trim();
const WECHAT_AUTH_SIMULATION_ENABLED =
  WECHAT_SIMULATION_ALLOWED && process.env.EXPO_PUBLIC_WECHAT_AUTH_SIMULATION === '1';
const WECHAT_PAY_SIMULATION_ENABLED =
  WECHAT_SIMULATION_ALLOWED && process.env.EXPO_PUBLIC_WECHAT_PAY_SIMULATION === '1';

export class WechatPayPendingConfirmationError extends Error {
  constructor(message = '未收到微信支付结果，请在订单列表确认后重试。') {
    super(message);
    this.name = 'WechatPayPendingConfirmationError';
  }
}

export function isWechatPayPendingConfirmationError(
  error: unknown
): error is WechatPayPendingConfirmationError {
  return error instanceof WechatPayPendingConfirmationError;
}

let registerTask: Promise<boolean> | null = null;
let wechatSdkCache: WechatSdk | null | undefined;
let activeWechatPayTask: Promise<
  | PayResultPayload
  | {
      errorCode: number;
      errorMessage: string;
      extraData: string;
      returnKey: string;
    }
> | null = null;
let nativeWechatPayLaunchTask: Promise<boolean> | null = null;

function releaseNativeWechatPayLaunchTask(task?: Promise<boolean> | null) {
  if (task && nativeWechatPayLaunchTask === task) {
    nativeWechatPayLaunchTask = null;
  }
}

function debugWechat(label: string, payload?: unknown) {
  debugLog('wechat', label, payload);
}

function maskText(value: string, keepStart = 6, keepEnd = 4) {
  if (value.length <= keepStart + keepEnd) {
    return value;
  }

  return `${value.slice(0, keepStart)}***${value.slice(-keepEnd)}`;
}

function normalizeWechatPayTimeStamp(value?: number) {
  if (value === undefined || !Number.isFinite(value)) {
    return undefined;
  }

  const normalized = value > 100000000000 ? Math.floor(value / 1000) : Math.floor(value);
  return normalized > 0 && normalized <= 2147483647 ? normalized : undefined;
}

function getWechatSdk(): WechatSdk | null {
  if (wechatSdkCache !== undefined) {
    return wechatSdkCache;
  }

  try {
    const runtimeModule = require('expo-wechat') as { default?: WechatSdk } & WechatSdk;
    wechatSdkCache = runtimeModule?.default ?? runtimeModule ?? null;
  } catch {
    wechatSdkCache = null;
  }

  return wechatSdkCache;
}

function requireWechatSdk() {
  const sdk = getWechatSdk();

  if (!sdk) {
    throw new Error('未检测到 ExpoWechat 原生模块，请使用 Dev Client 或正式包重新构建安装（Expo Go 不支持）。');
  }

  return sdk;
}

function launchWechatPay(wechatSdk: WechatSdk, options: PayOptions) {
  if (nativeWechatPayLaunchTask) {
    throw new Error('微信支付请求仍在处理中，请勿重复支付。');
  }

  const launchTask = wechatSdk.pay(options);
  nativeWechatPayLaunchTask = launchTask;
  void launchTask.then(
    () => {
      releaseNativeWechatPayLaunchTask(launchTask);
    },
    () => {
      releaseNativeWechatPayLaunchTask(launchTask);
    }
  );
  return launchTask;
}

const readString = readRemoteString;
const readNumber = readRemoteNumber;

function getWechatEnv() {
  return {
    appId: process.env.EXPO_PUBLIC_WECHAT_APP_ID?.trim() ?? '',
    universalLink: process.env.EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK?.trim() ?? '',
  };
}

function warnIfSimulationConfiguredForRelease() {
  if (WECHAT_SIMULATION_ALLOWED) {
    return;
  }

  const authSimulationRequested = process.env.EXPO_PUBLIC_WECHAT_AUTH_SIMULATION === '1';
  const paySimulationRequested = process.env.EXPO_PUBLIC_WECHAT_PAY_SIMULATION === '1';
  const debugCodeConfigured = Boolean(WECHAT_DEBUG_AUTH_CODE);

  if (!authSimulationRequested && !paySimulationRequested && !debugCodeConfigured) {
    return;
  }

  debugWechat('release build ignored wechat simulation config', {
    authSimulationRequested,
    paySimulationRequested,
    debugCodeConfigured,
  });
}

function assertWechatConfig() {
  const { appId, universalLink } = getWechatEnv();
  debugWechat('env detected', {
    appId: appId || '<empty>',
    hasUniversalLink: Boolean(universalLink),
    platform: Platform.OS,
  });

  if (!appId) {
    throw new Error('缺少 EXPO_PUBLIC_WECHAT_APP_ID，无法拉起微信授权。');
  }

  if (Platform.OS === 'ios' && !universalLink) {
    throw new Error('缺少 EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK，iOS 无法完成微信回调。');
  }

  return { appId, universalLink };
}

function resolveWechatErrorMessage(errorCode: number, fallback: string) {
  if (errorCode === WECHAT_RESULT_USER_CANCEL) {
    return '用户已取消操作';
  }

  if (errorCode === WECHAT_RESULT_AUTH_DENIED) {
    return '微信授权被拒绝';
  }

  if (errorCode === WECHAT_RESULT_UNSUPPORTED) {
    return '当前微信版本不支持该操作';
  }

  if (errorCode === WECHAT_RESULT_SENT_FAILED) {
    return '请求发送失败，请稍后重试';
  }

  return fallback;
}

function waitForWechatEvent(
  wechatSdk: WechatSdk,
  eventName: 'onAuthResult',
  timeoutMs: number
): WechatEventWaitTask<AuthResultPayload>;
function waitForWechatEvent(
  wechatSdk: WechatSdk,
  eventName: 'onPayResult',
  timeoutMs: number
): WechatEventWaitTask<PayResultPayload>;
function waitForWechatEvent(wechatSdk: WechatSdk, eventName: WechatEventName, timeoutMs: number) {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let subscription: ReturnType<WechatSdk['addListener']> | null = null;
  let settled = false;

  const dispose = () => {
    if (timeoutId) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }

    subscription?.remove();
    subscription = null;
  };

  const promise = new Promise<AuthResultPayload | PayResultPayload>((resolve, reject) => {
    const listener = (payload: AuthResultPayload | PayResultPayload) => {
      if (settled) {
        return;
      }

      settled = true;
      dispose();
      resolve(payload);
    };

    subscription =
      eventName === 'onAuthResult'
        ? wechatSdk.addListener('onAuthResult', listener)
        : wechatSdk.addListener('onPayResult', listener);

    timeoutId = setTimeout(() => {
      if (settled) {
        return;
      }

      settled = true;
      dispose();
      reject(new Error('微信响应超时，请重试。'));
    }, timeoutMs);
  });

  return {
    promise,
    dispose,
  };
}

export async function ensureWechatReady() {
  if (Platform.OS === 'web') {
    throw new Error('Web 端不支持微信登录/支付，请在 App 内操作。');
  }

  warnIfSimulationConfiguredForRelease();
  const wechatSdk = requireWechatSdk();
  const { appId, universalLink } = assertWechatConfig();
  debugWechat('ensure ready start', {
    isRegistered: wechatSdk.isRegistered,
    appId,
    universalLink,
  });

  if (wechatSdk.isRegistered) {
    debugWechat('sdk already registered');
    return wechatSdk;
  }

  if (!registerTask) {
    registerTask = wechatSdk.registerApp(appId, universalLink).finally(() => {
      registerTask = null;
    });
  }

  let registered = false;
  try {
    registered = await registerTask;
  } catch {
    throw new Error('微信服务暂不可用，请稍后重试。');
  }
  debugWechat('register result', { registered });

  if (!registered) {
    throw new Error('微信服务暂不可用，请稍后重试。');
  }

  return wechatSdk;
}

export async function requestWechatLoginCode() {
  if (WECHAT_AUTH_SIMULATION_ENABLED && WECHAT_DEBUG_AUTH_CODE) {
    debugWechat('auth simulation enabled, use debug code', {
      code: WECHAT_DEBUG_AUTH_CODE,
    });
    return {
      code: WECHAT_DEBUG_AUTH_CODE,
      openId: undefined,
    };
  }

  const wechatSdk = await ensureWechatReady();

  const installed = await wechatSdk.isWXAppInstalled();
  debugWechat('wx installed check', { installed });

  if (!installed) {
    throw new Error('请先安装微信客户端');
  }

  const state = `keaiji_${Date.now().toString(36)}`;
  debugWechat('send auth request', { scope: 'snsapi_userinfo', state });
  const authTask = waitForWechatEvent(wechatSdk, 'onAuthResult', WECHAT_AUTH_TIMEOUT_MS);
  try {
    const requestSent = await wechatSdk.sendAuthRequest('snsapi_userinfo', state);
    debugWechat('auth request sent', { requestSent });

    if (!requestSent) {
      throw new Error('拉起微信授权失败，请稍后重试。');
    }

    const authResult = await authTask.promise;
    debugWechat('auth callback result', authResult);

    if (authResult.errorCode !== WECHAT_RESULT_OK || !authResult.code?.trim()) {
      throw new Error(resolveWechatErrorMessage(authResult.errorCode, authResult.errorMessage || '微信登录失败'));
    }

    return {
      code: authResult.code.trim(),
      openId: authResult.openId?.trim() || undefined,
    };
  } finally {
    authTask.dispose();
  }
}

export function parseWechatPayOptions(payload: unknown): PayOptions | null {
  debugWechat('parse pay payload raw', payload);

  if (typeof payload === 'string' && payload.trim()) {
    try {
      return parseWechatPayOptions(JSON.parse(payload));
    } catch {
      return null;
    }
  }

  if (!payload || typeof payload !== 'object') {
    return null;
  }

  const source = payload as Record<string, unknown>;
  const nestedCandidateKeys = [
    'data',
    'result',
    'payData',
    'payInfo',
    'wechatPay',
    'wechatPayInfo',
    'wxPay',
    'wxPayInfo',
    'payment',
    'paymentData',
    'payParams',
  ];

  for (const key of nestedCandidateKeys) {
    const nestedValue = source[key];

    if (nestedValue && typeof nestedValue === 'object') {
      const nestedResult = parseWechatPayOptions(nestedValue);

      if (nestedResult) {
        return nestedResult;
      }
    }
  }

  const partnerId = readString(source, ['partnerId', 'partnerID', 'partnerid', 'mchId', 'mchid']);
  const prepayId = readString(source, ['prepayId', 'prepayID', 'prepayid', 'prepay_id']);
  const nonceStr = readString(source, ['nonceStr', 'nonceSTR', 'noncestr', 'nonce_str']);
  const timeStamp = normalizeWechatPayTimeStamp(readNumber(source, ['timeStamp', 'timestamp', 'time_stamp', 'time']));
  const sign = readString(source, ['sign', 'paySign', 'paysign', 'signValue']);
  const packageValue = readString(source, ['package', 'packageValue', 'packageStr', 'packageStrValue', 'pkg']);

  if (!partnerId || !prepayId || !nonceStr || !sign || !packageValue || timeStamp === undefined) {
    debugWechat('parse pay payload missing required fields', {
      hasPartnerId: Boolean(partnerId),
      hasPrepayId: Boolean(prepayId),
      hasNonceStr: Boolean(nonceStr),
      hasSign: Boolean(sign),
      hasPackage: Boolean(packageValue),
      timeStamp,
    });
    return null;
  }

  const extraData = readString(source, ['extraData', 'outTradeNo', 'orderNo']) || prepayId;
  const payOptions = {
    partnerId,
    prepayId,
    nonceStr,
    timeStamp,
    sign,
    package: packageValue,
    extraData,
  };
  debugWechat('parse pay payload normalized', {
    partnerId,
    prepayId,
    nonceStr,
    timeStamp,
    sign: maskText(sign),
    package: packageValue,
    extraData,
  });

  return payOptions;
}

async function performWechatPay(
  options: PayOptions,
  config?: {
    waitForResult?: boolean;
    resolveOnAppActive?: boolean;
  }
) {
  const waitForResult = config?.waitForResult !== false;
  const resolveOnAppActive = config?.resolveOnAppActive === true;

  if (WECHAT_PAY_SIMULATION_ENABLED) {
    debugWechat('pay simulation enabled', {
      ...options,
      sign: maskText(options.sign),
      waitForResult,
    });
    return {
      errorCode: WECHAT_RESULT_OK,
      errorMessage: '',
      extraData: options.extraData,
      returnKey: '',
    };
  }

  const wechatSdk = await ensureWechatReady();

  const installed = await wechatSdk.isWXAppInstalled();
  debugWechat('pay installed check', { installed });

  if (!installed) {
    throw new Error('请先安装微信客户端');
  }

  if (!wechatSdk.isRegistered) {
    debugWechat('sdk registration state changed before pay, retry ensure ready');
    await ensureWechatReady();
  }

  debugWechat('send pay request', {
    ...options,
    sign: maskText(options.sign),
    waitForResult,
  });

  if (!waitForResult) {
    const launchTask = launchWechatPay(wechatSdk, options);
    let appActiveSubscription: RemovableSubscription | null = null;
    const removeAppActiveSubscription = () => {
      appActiveSubscription?.remove();
      appActiveSubscription = null;
    };
    const appActiveTask = resolveOnAppActive
      ? new Promise<{ type: 'app-active' }>((resolve) => {
          let didLeaveApp = AppState.currentState !== 'active';
          appActiveSubscription = AppState.addEventListener('change', (nextState) => {
            if (nextState !== 'active') {
              didLeaveApp = true;
              return;
            }

            if (!didLeaveApp) {
              return;
            }

            removeAppActiveSubscription();
            resolve({ type: 'app-active' });
          });
        })
      : null;
    const launchResult = await Promise.race<
      | { type: 'result'; requestSent: boolean }
      | { type: 'error'; error: unknown }
      | { type: 'app-active' }
      | { type: 'timeout' }
    >([
      launchTask
        .then((requestSent) => ({
          type: 'result' as const,
          requestSent,
        }))
        .catch((error: unknown) => ({
          type: 'error' as const,
          error,
        })),
      ...(appActiveTask ? [appActiveTask] : []),
      new Promise<{ type: 'timeout' }>((resolve) => {
        setTimeout(() => {
          resolve({ type: 'timeout' });
        }, WECHAT_PAY_LAUNCH_TIMEOUT_MS);
      }),
    ]);
    removeAppActiveSubscription();

    if (launchResult.type === 'result') {
      debugWechat('pay request sent', {
        requestSent: launchResult.requestSent,
        waitForResult,
      });

      if (!launchResult.requestSent) {
        throw new Error('拉起微信支付失败，请稍后重试。');
      }
    } else if (launchResult.type === 'error') {
      throw launchResult.error;
    } else if (launchResult.type === 'app-active') {
      debugWechat('pay app returned active, continue by server status polling');
    } else {
      debugWechat('pay launch timeout, continue by server status polling', {
        timeoutMs: WECHAT_PAY_LAUNCH_TIMEOUT_MS,
      });

      void launchTask
        .then((requestSent) => {
          debugWechat('pay request settled after timeout', {
            requestSent,
          });
        })
        .catch((error: unknown) => {
          debugWechat('pay request failed after timeout', {
            error: error instanceof Error ? error.message : String(error),
          });
        });
    }

    return {
      errorCode: WECHAT_RESULT_OK,
      errorMessage: '',
      extraData: options.extraData,
      returnKey: '',
    };
  }

  const payTask = waitForWechatEvent(wechatSdk, 'onPayResult', WECHAT_PAY_TIMEOUT_MS);
  const launchAppStateSubscriptionRef: { current: RemovableSubscription | null } = { current: null };
  let appActiveSubscription: RemovableSubscription | null = null;
  let appActiveTimeoutId: ReturnType<typeof setTimeout> | null = null;
  const removeAppActiveSubscription = () => {
    appActiveSubscription?.remove();
    appActiveSubscription = null;

    if (appActiveTimeoutId) {
      clearTimeout(appActiveTimeoutId);
      appActiveTimeoutId = null;
    }
  };

  let launchTask: Promise<boolean> | null = null;

  try {
    launchTask = launchWechatPay(wechatSdk, options);
    const appLeftTask = new Promise<{ type: 'app-left' }>((resolve) => {
      if (AppState.currentState !== 'active') {
        resolve({ type: 'app-left' });
        return;
      }

      launchAppStateSubscriptionRef.current = AppState.addEventListener('change', (nextState) => {
        if (nextState !== 'active') {
          resolve({ type: 'app-left' });
        }
      });
    });
    const launchResult = await Promise.race<
      | { type: 'result'; requestSent: boolean }
      | { type: 'error'; error: unknown }
      | { type: 'app-left' }
      | { type: 'timeout' }
    >([
      launchTask
        .then((requestSent) => ({ type: 'result' as const, requestSent }))
        .catch((error: unknown) => ({ type: 'error' as const, error })),
      appLeftTask,
      new Promise<{ type: 'timeout' }>((resolve) => {
        setTimeout(() => resolve({ type: 'timeout' }), WECHAT_PAY_LAUNCH_TIMEOUT_MS);
      }),
    ]);
    launchAppStateSubscriptionRef.current?.remove();
    launchAppStateSubscriptionRef.current = null;

    if (launchResult.type === 'error') {
      throw launchResult.error;
    }

    if (launchResult.type === 'timeout') {
      throw new Error('拉起微信支付超时，请稍后重试。');
    }

    if (launchResult.type === 'result' && !launchResult.requestSent) {
      throw new Error('拉起微信支付失败，请稍后重试。');
    }

    debugWechat('pay request launched', launchResult);

    const appActiveTask = resolveOnAppActive
      ? new Promise<PayResultPayload>((_, reject) => {
          let didLeaveApp = launchResult.type === 'app-left' || AppState.currentState !== 'active';
          const rejectMissingCallback = () => {
            if (appActiveTimeoutId) {
              return;
            }

            appActiveTimeoutId = setTimeout(() => {
              debugWechat('pay returned active without callback', {
                graceMs: WECHAT_PAY_RETURN_GRACE_MS,
              });
              reject(new WechatPayPendingConfirmationError());
            }, WECHAT_PAY_RETURN_GRACE_MS);
          };

          appActiveSubscription = AppState.addEventListener('change', (nextState) => {
            if (nextState !== 'active') {
              didLeaveApp = true;

              if (appActiveTimeoutId) {
                clearTimeout(appActiveTimeoutId);
                appActiveTimeoutId = null;
              }
              return;
            }

            if (!didLeaveApp) {
              return;
            }

            rejectMissingCallback();
          });

          if (didLeaveApp && AppState.currentState === 'active') {
            rejectMissingCallback();
          }
        })
      : null;
    const payResult = await (appActiveTask ? Promise.race([payTask.promise, appActiveTask]) : payTask.promise);
    debugWechat('pay callback result', payResult);

    if (payResult.errorCode !== WECHAT_RESULT_OK) {
      throw new Error(resolveWechatErrorMessage(payResult.errorCode, payResult.errorMessage || '支付失败'));
    }

    return payResult;
  } finally {
    launchAppStateSubscriptionRef.current?.remove();
    removeAppActiveSubscription();
    payTask.dispose();
    // Some Android SDK versions do not settle pay() after returning from WeChat.
    // The callback/grace timeout above is terminal for this app-side attempt.
    releaseNativeWechatPayLaunchTask(launchTask);
  }
}

export function requestWechatPay(
  options: PayOptions,
  config?: {
    waitForResult?: boolean;
    resolveOnAppActive?: boolean;
  }
) {
  if (activeWechatPayTask) {
    throw new Error('已有一笔微信支付正在处理中，请勿重复支付。');
  }

  const payTask = performWechatPay(options, config);
  activeWechatPayTask = payTask;

  return payTask.finally(() => {
    if (activeWechatPayTask === payTask) {
      activeWechatPayTask = null;
    }
  });
}

export type WechatEvents = ExpoWechatModuleEvents;
