import { NativeModules, Platform } from 'react-native';

import { PRIVACY_POLICY_URL } from '@/constants/legal';
import {
  type CarrierAuthAgreement,
  getCarrierAuthAgreementFromName,
} from '@/features/account/carrier-auth-agreements';

type OneTapNativeModule = {
  init?: (code: string) => Promise<unknown> | unknown;
  checkEnvAvailable?: (type?: number) => Promise<unknown> | unknown;
  login?: (config?: Record<string, unknown>) => Promise<unknown> | unknown;
  preLogin?: (timeoutMs?: number) => Promise<unknown> | unknown;
  accelerateLoginPage?: (timeoutMs?: number) => Promise<unknown> | unknown;
  getCurrentCarrierName?: () => Promise<unknown> | unknown;
  getLoginToken?: (timeoutMs?: number) => Promise<unknown> | unknown;
  requestLoginToken?: (timeoutMs?: number) => Promise<unknown> | unknown;
  oneClickLogin?: (timeoutMs?: number) => Promise<unknown> | unknown;
  quitLoginPage?: () => Promise<unknown> | unknown;
};

type OneTapTokenPayload = {
  accessToken: string;
  maskedPhone?: string;
  vendor?: string;
};

const ONE_TAP_TIMEOUT_MS = 8000;
const ONE_TAP_LOGIN_TIMEOUT_MS = 15000;
const ONE_TAP_PREHEAT_TIMEOUT_SECONDS = 10;
const ONE_TAP_AUTH_SHEET_HEIGHT = 344;
const ONE_TAP_AUTH_SHEET_CORNER_RADIUS = 24;
const ONE_TAP_AUTH_SHEET_HORIZONTAL_MARGIN = 20;
const ONE_TAP_DEBUG_ACCESS_TOKEN = process.env.EXPO_PUBLIC_ONE_TAP_DEBUG_ACCESS_TOKEN?.trim();
const ONE_TAP_ALI_AUTH_CODE = process.env.EXPO_PUBLIC_ALI_AUTH_CODE?.trim();
const ONE_TAP_ALI_AUTH_CODE_IOS = process.env.EXPO_PUBLIC_ALI_AUTH_CODE_IOS?.trim();
const ONE_TAP_ALI_AUTH_CODE_ANDROID = process.env.EXPO_PUBLIC_ALI_AUTH_CODE_ANDROID?.trim();
const ONE_TAP_UI_PRIVACY_URL =
  process.env.EXPO_PUBLIC_ONE_TAP_PRIVACY_URL?.trim() || PRIVACY_POLICY_URL;
const ONE_TAP_UI_PROTOCOL_URL =
  process.env.EXPO_PUBLIC_ONE_TAP_PROTOCOL_URL?.trim() || 'https://example.com/service-agreement';
const ONE_TAP_UI_PRIVACY_TITLE = process.env.EXPO_PUBLIC_ONE_TAP_PRIVACY_NAME?.trim() || '隐私保护政策';
const ONE_TAP_UI_PROTOCOL_TITLE = process.env.EXPO_PUBLIC_ONE_TAP_PROTOCOL_NAME?.trim() || '用户协议';
const ONE_TAP_BRAND_COLOR = '#222222';
const ONE_TAP_TEXT_COLOR = '#222222';
const ONE_TAP_MUTED_TEXT_COLOR = '#9A9A9A';
const ONE_TAP_LINK_COLOR = '#4A4A4A';
const ONE_TAP_NETWORK_ERROR_MESSAGE = '运营商认证服务暂不可用，请检查网络后重试，或使用短信验证码登录。';
const ONE_TAP_FALLBACK_ERROR_MESSAGE = '运营商认证服务暂不可用，请使用短信验证码登录。';

let oneTapInitAttempted = false;
let currentCarrierAgreement: CarrierAuthAgreement | null = null;
let currentCarrierAgreementPromise: Promise<CarrierAuthAgreement | null> | null = null;
let oneTapWarmUpPromise: Promise<void> | null = null;

function getPlatformAliAuthCode() {
  if (Platform.OS === 'ios') {
    return ONE_TAP_ALI_AUTH_CODE_IOS || ONE_TAP_ALI_AUTH_CODE;
  }

  if (Platform.OS === 'android') {
    return ONE_TAP_ALI_AUTH_CODE_ANDROID || ONE_TAP_ALI_AUTH_CODE;
  }

  return ONE_TAP_ALI_AUTH_CODE;
}

export class OneTapLoginError extends Error {
  readonly code: 'unsupported' | 'cancelled' | 'timeout' | 'failed';

  constructor(code: 'unsupported' | 'cancelled' | 'timeout' | 'failed', message: string) {
    super(message);
    this.name = 'OneTapLoginError';
    this.code = code;
  }
}

function getOneTapNativeModule() {
  const candidates = [
    'AliAuthModern',
    'ExpoAliyunNumberAuth',
    'AliyunNumberAuth',
    'AliyunOneClickLogin',
    'NumberAuth',
  ];

  for (const name of candidates) {
    const module = (NativeModules as Record<string, unknown>)[name];

    if (module && typeof module === 'object') {
      return module as OneTapNativeModule;
    }
  }

  return null;
}

function readDeepString(source: unknown, keys: string[]): string {
  if (typeof source === 'string' && source.trim()) {
    return source.trim();
  }

  if (!source || typeof source !== 'object') {
    return '';
  }

  const record = source as Record<string, unknown>;

  for (const key of keys) {
    const value = record[key];

    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }

  const nestedKeys = ['data', 'result', 'payload', 'response', 'tokenInfo'];

  for (const key of nestedKeys) {
    const nested = record[key];
    const nestedValue = readDeepString(nested, keys);

    if (nestedValue) {
      return nestedValue;
    }
  }

  return '';
}

function inferErrorCode(source: unknown) {
  const rawCode = readDeepString(source, ['code', 'resultCode', 'errorCode', 'retCode', 'status']);

  if (!rawCode) {
    return undefined;
  }

  return rawCode;
}

function isCancelCode(code?: string) {
  if (!code) {
    return false;
  }

  return ['700000', '700001', '-2'].includes(code);
}

function isTimeoutCode(code?: string) {
  if (!code) {
    return false;
  }

  return ['600015', '600014'].includes(code);
}

function isUnsupportedCode(code?: string) {
  if (!code) {
    return false;
  }

  return ['600004', '600007', '600008', '600009', '600017'].includes(code);
}

function normalizeOneTapErrorMessage(source: unknown, fallbackMessage = ONE_TAP_FALLBACK_ERROR_MESSAGE) {
  const rawMessage =
    readDeepString(source, ['msg', 'message', 'errorMsg', 'errorMessage']) ||
    (source instanceof Error ? source.message : '') ||
    fallbackMessage;
  const normalizedMessage = rawMessage.trim();
  const lowerMessage = normalizedMessage.toLowerCase();

  if (lowerMessage.includes('init') || lowerMessage.includes('初始化')) {
    return '一键登录服务暂不可用，请使用短信验证码登录。';
  }

  if (
    lowerMessage.includes('unable to reach the server') ||
    lowerMessage.includes('network') ||
    lowerMessage.includes('timed out') ||
    lowerMessage.includes('timeout') ||
    lowerMessage.includes('could not connect') ||
    lowerMessage.includes('failed to connect')
  ) {
    return ONE_TAP_NETWORK_ERROR_MESSAGE;
  }

  if (!normalizedMessage || /^[\x00-\x7F\s.,!?'"():;\-[\]/\\]+$/.test(normalizedMessage)) {
    return fallbackMessage;
  }

  return normalizedMessage;
}

function normalizeTokenPayload(source: unknown): OneTapTokenPayload | null {
  const accessToken = readDeepString(source, ['accessToken', 'token', 'loginToken', 'authToken']);

  if (!accessToken) {
    return null;
  }

  return {
    accessToken,
    maskedPhone: readDeepString(source, ['phone', 'mobile', 'maskedPhone', 'phoneNumber']) || undefined,
    vendor: readDeepString(source, ['vendor', 'operatorType', 'carrier']) || undefined,
  };
}

async function invokeMaybeAsync<T = unknown>(value: Promise<T> | T) {
  return await value;
}

async function quitOneTapLoginPage(module: OneTapNativeModule) {
  if (typeof module.quitLoginPage !== 'function') {
    return;
  }

  try {
    await invokeMaybeAsync(module.quitLoginPage());
  } catch {
    // 关闭授权页失败不影响后续错误提示和降级登录。
  }
}

function asBoolean(value: unknown) {
  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'number') {
    return value !== 0;
  }

  if (typeof value === 'string') {
    return ['1', 'true', 'ok', 'success'].includes(value.trim().toLowerCase());
  }

  return false;
}

async function ensureOneTapInitialized(module: OneTapNativeModule) {
  const platformAliAuthCode = getPlatformAliAuthCode();

  if (!oneTapInitAttempted && typeof module.init === 'function' && platformAliAuthCode) {
    oneTapInitAttempted = true;

    try {
      await invokeMaybeAsync(module.init(platformAliAuthCode));
    } catch {
      // init 失败不立刻中断，后续仍尝试拉起登录拿明确错误码。
    }
  }
}

async function assertOneTapEnvAvailable(module: OneTapNativeModule) {
  if (typeof module.checkEnvAvailable !== 'function') {
    return;
  }

  try {
    const envResult = await invokeMaybeAsync(module.checkEnvAvailable(2));
    if (!asBoolean(envResult)) {
      throw new OneTapLoginError('unsupported', '当前网络环境暂不支持一键登录，请改用短信验证码登录。');
    }
  } catch (error) {
    const maybeCode = inferErrorCode(error);

    if (isUnsupportedCode(maybeCode)) {
      throw new OneTapLoginError('unsupported', '当前环境不支持一键登录，请改用短信验证码登录。');
    }

    if (error instanceof OneTapLoginError) {
      throw error;
    }
  }
}

async function preheatOneTapLoginPage(module: OneTapNativeModule, throwUnsupported: boolean) {
  if (typeof module.preLogin === 'function') {
    try {
      await invokeMaybeAsync(module.preLogin(ONE_TAP_TIMEOUT_MS));
    } catch (error) {
      const errorCode = inferErrorCode(error);

      if (throwUnsupported && isUnsupportedCode(errorCode)) {
        throw new OneTapLoginError('unsupported', '当前网络环境暂不支持本机号码一键登录，请使用短信验证码登录。');
      }
    }

    return;
  }

  if (typeof module.accelerateLoginPage === 'function') {
    try {
      await invokeMaybeAsync(module.accelerateLoginPage(ONE_TAP_PREHEAT_TIMEOUT_SECONDS));
    } catch (error) {
      const errorCode = inferErrorCode(error);

      if (throwUnsupported && isUnsupportedCode(errorCode)) {
        throw new OneTapLoginError('unsupported', '当前网络环境暂不支持本机号码一键登录，请使用短信验证码登录。');
      }
    }
  }
}

async function readCurrentCarrierName(module: OneTapNativeModule) {
  if (typeof module.getCurrentCarrierName !== 'function') {
    return '';
  }

  try {
    const result = await invokeMaybeAsync(module.getCurrentCarrierName());
    return readDeepString(result, ['carrier', 'carrierName', 'vendor', 'operatorType', 'name']);
  } catch {
    return '';
  }
}

async function resolveCurrentCarrierAgreementWithModule(module: OneTapNativeModule, shouldPreheat: boolean) {
  try {
    await ensureOneTapInitialized(module);

    if (shouldPreheat) {
      await assertOneTapEnvAvailable(module);
      await preheatOneTapLoginPage(module, false);
    }

    const carrierName = await readCurrentCarrierName(module);
    const agreement = getCarrierAuthAgreementFromName(carrierName);

    if (agreement) {
      currentCarrierAgreement = agreement;
    }

    return agreement;
  } catch {
    return currentCarrierAgreement;
  }
}

export function getLatestCarrierAuthAgreement() {
  return currentCarrierAgreement;
}

export async function resolveCurrentCarrierAuthAgreement(options: { force?: boolean; preheat?: boolean } = {}) {
  if (ONE_TAP_DEBUG_ACCESS_TOKEN || Platform.OS === 'web') {
    return currentCarrierAgreement;
  }

  const module = getOneTapNativeModule();

  if (!module) {
    return currentCarrierAgreement;
  }

  if (currentCarrierAgreement && !options.force) {
    return currentCarrierAgreement;
  }

  if (currentCarrierAgreementPromise && !options.force) {
    return currentCarrierAgreementPromise;
  }

  currentCarrierAgreementPromise = (async () => {
    if (options.preheat ?? true) {
      await warmUpOneTapLoginPage();
    }
    return resolveCurrentCarrierAgreementWithModule(module, false);
  })().finally(
    () => {
      currentCarrierAgreementPromise = null;
    }
  );

  return currentCarrierAgreementPromise;
}

export async function warmUpOneTapLoginPage() {
  if (ONE_TAP_DEBUG_ACCESS_TOKEN || Platform.OS === 'web') {
    return;
  }

  const module = getOneTapNativeModule();

  if (!module) {
    return;
  }

  if (!oneTapWarmUpPromise) {
    oneTapWarmUpPromise = (async () => {
      try {
        await ensureOneTapInitialized(module);
        await assertOneTapEnvAvailable(module);
        await preheatOneTapLoginPage(module, false);
        await resolveCurrentCarrierAgreementWithModule(module, false);
      } catch {
        // 预热失败时仍保留用户点击后的正式取号流程。
      }
    })().finally(() => { oneTapWarmUpPromise = null; });
  }
  await oneTapWarmUpPromise;
}

export async function requestOneTapAccessToken(): Promise<OneTapTokenPayload> {
  if (ONE_TAP_DEBUG_ACCESS_TOKEN) {
    return {
      accessToken: ONE_TAP_DEBUG_ACCESS_TOKEN,
    };
  }

  if (Platform.OS === 'web') {
    throw new OneTapLoginError('unsupported', 'Web 端不支持一键登录，请改用手机号验证码登录。');
  }

  const module = getOneTapNativeModule();

  if (!module) {
    throw new OneTapLoginError(
      'unsupported',
      '当前安装包未集成阿里云号码认证 SDK，请改用手机号验证码登录。'
    );
  }

  await oneTapWarmUpPromise;
  await currentCarrierAgreementPromise;
  await ensureOneTapInitialized(module);
  await assertOneTapEnvAvailable(module);
  await preheatOneTapLoginPage(module, true);
  const carrierAgreement = await resolveCurrentCarrierAgreementWithModule(module, false);

  if (typeof module.login === 'function') {
    let modernResult: unknown;
    const carrierPrivacyConfig: Record<string, unknown> = carrierAgreement && Platform.OS !== 'android'
      ? {
          privacyThreeName: carrierAgreement.title,
          privacyThreeUrl: carrierAgreement.url,
          privacyConnectTexts: ['、', '以及', ''],
        }
      : {
          privacyOperatorIndex: 2,
          privacyConnectTexts: ['、', '以及', '、'],
          vendorPrivacyPrefix: '《',
          vendorPrivacySuffix: '》',
        };

    try {
      modernResult = await invokeMaybeAsync(
        module.login({
          loginTimeoutMs: ONE_TAP_LOGIN_TIMEOUT_MS,
          authPageHeight: ONE_TAP_AUTH_SHEET_HEIGHT,
          dialogHeight: ONE_TAP_AUTH_SHEET_HEIGHT,
          dialogBottom: true,
          ...(Platform.OS === 'android' ? { dialogOffsetY: 24 } : {}),
          authPageMaskAlpha: 0.2,
          dialogAlpha: 0.2,
          tapAuthPageMaskClosePage: true,
          authPageCornerRadius: ONE_TAP_AUTH_SHEET_CORNER_RADIUS,
          navColor: '#FFFFFF',
          navTitle: '本机号码登录',
          navTitleColor: ONE_TAP_TEXT_COLOR,
          navTitleSize: 18,
          navIsHidden: true,
          hideNavBackItem: true,
          logoIsHidden: true,
          statusBarColor: '#FFFFFF',
          lightStatusBar: true,
          backgroundColor: '#FFFFFF',
          numberColor: ONE_TAP_TEXT_COLOR,
          numberSize: 23,
          numberOffsetY: 50,
          sloganText: '运营商提供本机号码认证服务',
          sloganTextColor: ONE_TAP_MUTED_TEXT_COLOR,
          sloganTextSize: 13,
          sloganOffsetY: 88,
          mainColor: ONE_TAP_BRAND_COLOR,
          loginBtnText: '本机号码一键登录',
          loginBtnTextColor: '#FFFFFF',
          loginBtnTextSize: 16,
          loginBtnHeight: 50,
          loginBtnMarginHorizontal: ONE_TAP_AUTH_SHEET_HORIZONTAL_MARGIN,
          loginBtnCornerRadius: 25,
          loginBtnOffsetY: 146,
          changeBtnIsHidden: true,
          privacyName: ONE_TAP_UI_PROTOCOL_TITLE,
          privacyUrl: ONE_TAP_UI_PROTOCOL_URL,
          privacyTwoName: ONE_TAP_UI_PRIVACY_TITLE,
          privacyTwoUrl: ONE_TAP_UI_PRIVACY_URL,
          checkBoxIsChecked: true,
          checkBoxIsHidden: true,
          privacyBaseColor: ONE_TAP_MUTED_TEXT_COLOR,
          privacyColor: ONE_TAP_LINK_COLOR,
          privacyBefore: '我已阅读并同意',
          privacyEnd: '',
          privacyTextSize: 11,
          privacyMargin: ONE_TAP_AUTH_SHEET_HORIZONTAL_MARGIN,
          privacyOffsetY: 238,
          privacyAlignment: 1,
          privacyAlertIsNeedShow: false,
          privacyAlertIsNeedAutoLogin: true,
          privacyAlertTitleContent: '服务协议及隐私保护',
          privacyAlertBtnContent: '同意并继续',
          ...carrierPrivacyConfig,
        })
      );
    } catch (error) {
      const errorCode = inferErrorCode(error);

      if (isCancelCode(errorCode)) {
        throw new OneTapLoginError('cancelled', '已取消一键登录');
      }

      await quitOneTapLoginPage(module);

      if (isTimeoutCode(errorCode)) {
        throw new OneTapLoginError('timeout', '运营商认证服务响应超时，请使用短信验证码登录。');
      }

      if (isUnsupportedCode(errorCode)) {
        throw new OneTapLoginError('unsupported', '当前网络环境暂不支持本机号码一键登录，请使用短信验证码登录。');
      }

      const message = normalizeOneTapErrorMessage(error);
      throw new OneTapLoginError('failed', message);
    }

    if (typeof module.quitLoginPage === 'function') {
      await invokeMaybeAsync(module.quitLoginPage());
    }

    if (typeof modernResult === 'string' && modernResult.trim()) {
      return {
        accessToken: modernResult.trim(),
      };
    }
  }

  const tokenInvoker =
    module.getLoginToken ?? module.requestLoginToken ?? module.oneClickLogin;

  if (typeof tokenInvoker !== 'function') {
    throw new OneTapLoginError(
      'unsupported',
      '当前安装包未提供一键登录拉起能力，请改用手机号验证码登录。'
    );
  }

  let rawResult: unknown;

  try {
    rawResult = await invokeMaybeAsync(tokenInvoker.call(module, ONE_TAP_TIMEOUT_MS));
  } catch (error) {
    const message = normalizeOneTapErrorMessage(error, '一键登录拉起失败，请使用短信验证码登录。');
    throw new OneTapLoginError('failed', message);
  }

  const tokenPayload = normalizeTokenPayload(rawResult);

  if (tokenPayload) {
    return tokenPayload;
  }

  const errorCode = inferErrorCode(rawResult);

  if (isCancelCode(errorCode)) {
    throw new OneTapLoginError('cancelled', '已取消一键登录');
  }

  if (isTimeoutCode(errorCode)) {
    throw new OneTapLoginError('timeout', '运营商认证服务响应超时，请使用短信验证码登录。');
  }

  if (isUnsupportedCode(errorCode)) {
    throw new OneTapLoginError('unsupported', '当前网络环境暂不支持本机号码一键登录，请使用短信验证码登录。');
  }

  const errorMessage = normalizeOneTapErrorMessage(rawResult);
  throw new OneTapLoginError('failed', errorMessage);
}
