import ExpoWechat, {
  ResultErrorCode,
  type AuthResultPayload,
  type ExpoWechatModuleEvents,
  type PayOptions,
  type PayResultPayload,
} from 'expo-wechat';
import { Platform } from 'react-native';

type WechatEventName = 'onAuthResult' | 'onPayResult';
type WechatEventWaitTask<T> = {
  promise: Promise<T>;
  dispose: () => void;
};

const WECHAT_AUTH_TIMEOUT_MS = 120000;
const WECHAT_PAY_TIMEOUT_MS = 180000;

let registerTask: Promise<boolean> | null = null;

function readString(source: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = source[key];

    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }

  return '';
}

function readNumber(source: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = source[key];

    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }

    if (typeof value === 'string' && value.trim()) {
      const nextValue = Number(value);

      if (Number.isFinite(nextValue)) {
        return nextValue;
      }
    }
  }

  return undefined;
}

function getWechatEnv() {
  return {
    appId: process.env.EXPO_PUBLIC_WECHAT_APP_ID?.trim() ?? '',
    universalLink: process.env.EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK?.trim() ?? '',
  };
}

function assertWechatConfig() {
  const { appId, universalLink } = getWechatEnv();

  if (!appId) {
    throw new Error('缺少 EXPO_PUBLIC_WECHAT_APP_ID，无法拉起微信授权。');
  }

  if (Platform.OS === 'ios' && !universalLink) {
    throw new Error('缺少 EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK，iOS 无法完成微信回调。');
  }

  return { appId, universalLink };
}

function resolveWechatErrorMessage(errorCode: ResultErrorCode, fallback: string) {
  if (errorCode === ResultErrorCode.userCancel) {
    return '用户已取消操作';
  }

  if (errorCode === ResultErrorCode.authDenied) {
    return '微信授权被拒绝';
  }

  if (errorCode === ResultErrorCode.unsupported) {
    return '当前微信版本不支持该操作';
  }

  if (errorCode === ResultErrorCode.sentFailed) {
    return '请求发送失败，请稍后重试';
  }

  return fallback;
}

function waitForWechatEvent(eventName: 'onAuthResult', timeoutMs: number): WechatEventWaitTask<AuthResultPayload>;
function waitForWechatEvent(eventName: 'onPayResult', timeoutMs: number): WechatEventWaitTask<PayResultPayload>;
function waitForWechatEvent(eventName: WechatEventName, timeoutMs: number) {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let subscription: ReturnType<typeof ExpoWechat.addListener> | null = null;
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
        ? ExpoWechat.addListener('onAuthResult', listener)
        : ExpoWechat.addListener('onPayResult', listener);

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

  const { appId, universalLink } = assertWechatConfig();

  if (ExpoWechat.isRegistered) {
    return true;
  }

  if (!registerTask) {
    registerTask = ExpoWechat.registerApp(appId, universalLink).finally(() => {
      registerTask = null;
    });
  }

  const registered = await registerTask;

  if (!registered) {
    throw new Error('微信 SDK 初始化失败，请检查 appId 和 universalLink 配置。');
  }

  return true;
}

export async function requestWechatLoginCode() {
  await ensureWechatReady();

  const installed = await ExpoWechat.isWXAppInstalled();

  if (!installed) {
    throw new Error('请先安装微信客户端');
  }

  const state = `keaiji_${Date.now().toString(36)}`;
  const authTask = waitForWechatEvent('onAuthResult', WECHAT_AUTH_TIMEOUT_MS);
  try {
    const requestSent = await ExpoWechat.sendAuthRequest('snsapi_userinfo', state);

    if (!requestSent) {
      throw new Error('拉起微信授权失败，请稍后重试。');
    }

    const authResult = await authTask.promise;

    if (authResult.errorCode !== ResultErrorCode.ok || !authResult.code?.trim()) {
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
  const partnerId = readString(source, ['partnerId', 'partnerID', 'partnerid', 'mchId', 'mchid']);
  const prepayId = readString(source, ['prepayId', 'prepayID', 'prepayid', 'prepay_id']);
  const nonceStr = readString(source, ['nonceStr', 'nonceSTR', 'noncestr', 'nonce_str']);
  const timeStamp = readNumber(source, ['timeStamp', 'timestamp', 'time_stamp', 'time']);
  const sign = readString(source, ['sign', 'paySign', 'paysign', 'signValue']);
  const packageValue = readString(source, ['package', 'packageValue', 'packageStr', 'packageStrValue', 'pkg']);

  if (!partnerId || !prepayId || !nonceStr || !sign || !packageValue || timeStamp === undefined) {
    return null;
  }

  const extraData = readString(source, ['extraData', 'outTradeNo', 'orderNo']) || prepayId;

  return {
    partnerId,
    prepayId,
    nonceStr,
    timeStamp,
    sign,
    package: packageValue,
    extraData,
  };
}

export async function requestWechatPay(options: PayOptions) {
  await ensureWechatReady();

  const installed = await ExpoWechat.isWXAppInstalled();

  if (!installed) {
    throw new Error('请先安装微信客户端');
  }

  const payTask = waitForWechatEvent('onPayResult', WECHAT_PAY_TIMEOUT_MS);
  try {
    const requestSent = await ExpoWechat.pay(options);

    if (!requestSent) {
      throw new Error('拉起微信支付失败，请稍后重试。');
    }

    const payResult = await payTask.promise;

    if (payResult.errorCode !== ResultErrorCode.ok) {
      throw new Error(resolveWechatErrorMessage(payResult.errorCode, payResult.errorMessage || '支付失败'));
    }

    return payResult;
  } finally {
    payTask.dispose();
  }
}

export type WechatEvents = ExpoWechatModuleEvents;
