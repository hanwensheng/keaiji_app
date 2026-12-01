import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  ApiError,
  assertApiResult,
  clearAuthTokens,
  debugLog,
  getAccessToken,
  setAuthTokens,
  unwrapApiResult,
} from '@/api';
import { authApi, userAddressApi, userApi } from '@/api/modules';
import type { AppUserAddressBean, AppUserAddressBeanVO, AppUserMinBean, LoginVO } from '@/api/modules/openapi-types';
import { suspendDiyDraftSession, switchDiyDraftAccount, cancelGuestDiyLogin, isDiyDraftSessionReady } from '@/features/diy/draft';
import { setLatestLoginReturnTo } from './login-return-to';
import { resetMaterialCopyrightConsent } from './material-copyright-consent';
import { clearPreviewSessions } from '@/features/diy/preview/session';
import { resetCutoutSession, syncCutoutCount } from '@/features/diy/cutout-session';
import { clearAccountLocalData } from '@/features/app-cache/repository';
import { requestOneTapAccessToken } from '@/features/account/one-tap-client';
import { extractRemoteArray, readRemoteBoolean, readRemoteId, readRemoteString } from '@/utils/remote-data';

import type {
  AccountAddress,
  AccountAddressInput,
  AccountInviteProgram,
  AccountInviteRecord,
  AccountProfile,
} from './types';

const ACCOUNT_PROFILE_STORAGE_KEY = 'account.profile.v1';
const ACCOUNT_PROFILE_LISTENERS = new Set<(profile: AccountProfile) => void>();

export function subscribeToAccountProfileUpdates(listener: (profile: AccountProfile) => void) {
  ACCOUNT_PROFILE_LISTENERS.add(listener);

  return () => {
    ACCOUNT_PROFILE_LISTENERS.delete(listener);
  };
}

function notifyAccountProfileUpdated(profile: AccountProfile) {
  ACCOUNT_PROFILE_LISTENERS.forEach((listener) => listener(profile));
}
type RemoteUserPayload = Partial<LoginVO> & Record<string, unknown>;
type RemoteAddressPayload = Partial<AppUserAddressBeanVO> & Record<string, unknown>;

/**
 * 生成轻量唯一 ID。
 */
function createAccountId(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 手机号归一化，只保留数字。
 */
export function normalizePhoneNumber(phone: string) {
  return phone.replace(/\D/g, '').slice(0, 11);
}

/**
 * 将手机号脱敏展示。
 */
export function maskPhoneNumber(phone: string) {
  const normalized = normalizePhoneNumber(phone);

  if (normalized.length < 7) {
    return normalized;
  }

  return `${normalized.slice(0, 3)}****${normalized.slice(-4)}`;
}

const DEFAULT_PROFILE: AccountProfile = {
  isLoggedIn: false,
  nickname: '刻爱记用户',
  avatarUrl: '',
  countryId: '',
  userId: '',
  phone: '',
  loginMethod: 'unknown',
  notificationsEnabled: true,
  personalizedRecommendationEnabled: false,
  wechatBound: false,
  addresses: [],
  coupons: [],
  inviteProgram: {
    inviteCode: '',
    submittedInviteCode: '',
    invitedCount: 0,
    orderedCount: 0,
    earnedAllowance: 0,
    withdrawableAllowance: 0,
    records: [],
  },
};

const WECHAT_PHONE_UNBOUND_CODE = '1008';

/**
 * 微信登录成功但后端提示未绑定手机号时，用这个错误把 openId 带到绑定流程。
 */
export class WechatPhoneUnboundError extends Error {
  openId: string;

  constructor(openId: string, message = '请先绑定手机号后再继续微信登录') {
    super(message);
    this.name = 'WechatPhoneUnboundError';
    this.openId = openId;
  }
}

function debugSms(label: string, payload?: unknown) {
  debugLog('sms', label, payload);
}

function sanitizeAccountStorageToken(value: string) {
  return value.trim().replace(/[^0-9A-Za-z_-]/g, '_').slice(0, 80);
}

const readString = readRemoteString;
const readId = readRemoteId;

function readBoolean(source: Record<string, unknown>, keys: string[]) {
  return readRemoteBoolean(source, keys) ?? false;
}

function hasRemoteField(source: Record<string, unknown>, keys: string[]) {
  return keys.some((key) => Object.prototype.hasOwnProperty.call(source, key));
}

function shouldFallbackToLocal(error: unknown) {
  return error instanceof ApiError ? error.isNetworkError || error.isTimeout : false;
}

function toApiId(value?: string) {
  if (!value || !/^\d+$/.test(value)) {
    return undefined;
  }

  const numeric = Number(value);
  return Number.isSafeInteger(numeric) ? numeric : value;
}

function readDeepString(source: unknown, keys: string[]): string {
  if (typeof source === 'string' && source.trim()) {
    return source.trim();
  }

  if (typeof source === 'number' && Number.isFinite(source)) {
    return String(source);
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

    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
  }

  for (const nestedKey of ['data', 'result', 'payload']) {
    const nestedValue = record[nestedKey];
    const nestedResult = readDeepString(nestedValue, keys);

    if (nestedResult) {
      return nestedResult;
    }
  }

  return '';
}

function isWechatPhoneUnboundCode(code: unknown) {
  return String(code ?? '').trim() === WECHAT_PHONE_UNBOUND_CODE;
}

function splitAddressRegion(region: string) {
  const tokens = region
    .replace(/[，,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

  return {
    province: tokens[0] ?? '',
    city: tokens[1] ?? '',
    district: tokens[2] ?? '',
  };
}

function normalizeAddressInput(input: AccountAddressInput): AccountAddressInput {
  return {
    ...input,
    recipientName: input.recipientName.trim(),
    phone: normalizePhoneNumber(input.phone),
    region: input.region.trim(),
    addressLine: input.addressLine.trim(),
    clipboardText: (input.clipboardText ?? '').trim(),
    isDefault: Boolean(input.isDefault),
  };
}

function toAddressInput(address: AccountAddress): AccountAddressInput {
  return {
    recipientName: address.recipientName,
    phone: address.phone,
    region: address.region,
    addressLine: address.addressLine,
    clipboardText: address.clipboardText ?? '',
    isDefault: address.isDefault,
  };
}

function mapRemoteAddress(input: RemoteAddressPayload): AccountAddress {
  const province = readString(input, ['province']);
  const city = readString(input, ['city']);
  const district = readString(input, ['district']);
  const street = readString(input, ['street']);
  const region = readString(input, ['region']) || [province, city, district, street].filter(Boolean).join(' ');

  return mergeAccountAddress({
    id: readId(input, ['pkId', 'id', 'addressId']),
    region,
    addressLine: readString(input, ['detail', 'detailAddress', 'addressLine', 'address']),
    recipientName: readString(input, ['name', 'recipient', 'recipientName', 'receiver', 'consignee', 'userName']),
    phone: normalizePhoneNumber(readString(input, ['phone', 'recipientPhone', 'receiverPhone', 'mobile'])),
    clipboardText: readString(input, ['clipboardText', 'raw_address']),
    isDefault: readBoolean(input, [
      'isDefault',
      'defaultAddress',
      'isDefaultAddress',
      'addressIsDefault',
      'defaultFlag',
      'defaultStatus',
    ]),
  });
}

function extractRemoteAddressList(data: unknown) {
  return extractRemoteArray<RemoteAddressPayload>(data);
}

function toRemoteAddressPayload(
  input: AccountAddressInput,
  options?: { pkId?: string; userId?: string; countryId?: string }
) {
  const normalizedInput = normalizeAddressInput(input);
  const { province, city, district } = splitAddressRegion(normalizedInput.region);
  const userId = toApiId(options?.userId);
  const countryId = toApiId(options?.countryId);
  const payload: Record<string, unknown> = {
    addressType: 'home',
    province: province || undefined,
    city: city || undefined,
    // 后端要求 district 必传；地址解析只识别到省市时，用城市名兜底保存。
    district: district || city || province || undefined,
    detailAddress: normalizedInput.addressLine,
    isDefault: normalizedInput.isDefault ? 1 : 0,
    country: countryId || 1,
    userId,
    recipient: normalizedInput.recipientName,
    recipientName: normalizedInput.recipientName,
    recipientPhone: normalizedInput.phone,
    phone: normalizedInput.phone,
  };
  const pkId = toApiId(options?.pkId);

  if (pkId !== undefined) {
    payload.pkId = pkId;
  } else if (options?.pkId) {
    payload.pkId = options.pkId;
  }

  return payload as AppUserAddressBean;
}

function mapRemoteProfile(input: RemoteUserPayload, current?: Partial<AccountProfile>): Partial<AccountProfile> {
  const nickname =
    readString(input, ['userName', 'username', 'nickName', 'nickname']) ||
    current?.nickname ||
    DEFAULT_PROFILE.nickname;
  const avatarUrl =
    readString(input, ['userImg', 'avatar', 'avatarUrl', 'headImg']) || current?.avatarUrl || DEFAULT_PROFILE.avatarUrl;
  const phoneKeys = ['userPhone', 'phone', 'mobile'];
  const hasPhoneField = hasRemoteField(input, phoneKeys);
  const phone = hasPhoneField
    ? normalizePhoneNumber(readString(input, phoneKeys))
    : current?.phone || DEFAULT_PROFILE.phone;
  const userId =
    readId(input, ['pkId', 'userId', 'id', 'uid', 'memberId']) || current?.userId || DEFAULT_PROFILE.userId;
  const countryId =
    readId(input, ['countryId']) || current?.countryId || DEFAULT_PROFILE.countryId;
  const wechatOpenIdKeys = ['wechatOpenId', 'openId'];
  const hasWechatOpenIdField = hasRemoteField(input, wechatOpenIdKeys);
  const wechatOpenId = hasWechatOpenIdField
    ? readString(input, wechatOpenIdKeys)
    : current?.wechatOpenId || '';
  return {
    isLoggedIn: true,
    nickname,
    avatarUrl,
    countryId,
    userId,
    phone,
    wechatOpenId: wechatOpenId || undefined,
    wechatBound: hasWechatOpenIdField ? Boolean(wechatOpenId) : Boolean(current?.wechatBound),
    loginMethod: current?.loginMethod ?? DEFAULT_PROFILE.loginMethod,
  };
}

/**
 * 邀请码归一化。
 */
export function normalizeInviteCode(code: string) {
  return code.replace(/\s+/g, '').replace(/[^0-9A-Za-z]/g, '').slice(0, 12);
}

function mergeAccountAddress(input?: Partial<AccountAddress> | null): AccountAddress {
  return {
    id: input?.id ?? createAccountId('address'),
    region: typeof input?.region === 'string' ? input.region : '',
    addressLine: typeof input?.addressLine === 'string' ? input.addressLine : '',
    recipientName: typeof input?.recipientName === 'string' ? input.recipientName : '',
    phone: normalizePhoneNumber(input?.phone ?? ''),
    clipboardText: typeof input?.clipboardText === 'string' ? input.clipboardText : '',
    isDefault: Boolean(input?.isDefault),
  };
}

/**
 * 规范化地址列表：最多保留一个默认地址，同时允许没有默认地址。
 */
function normalizeAddresses(addresses: AccountAddress[]) {
  if (addresses.length === 0) {
    return [];
  }

  const mergedAddresses = addresses.map((address) => mergeAccountAddress(address));
  let hasDefault = false;

  return mergedAddresses.map((address) => {
    const isDefault = address.isDefault && !hasDefault;

    if (isDefault) {
      hasDefault = true;
    }

    return {
      ...address,
      isDefault,
    };
  });
}

/**
 * 合并单条邀请记录。
 */
function mergeInviteRecord(input?: Partial<AccountInviteRecord> | null, index = 0): AccountInviteRecord {
  const normalizedRewardAmount =
    typeof input?.rewardAmount === 'number' && Number.isFinite(input.rewardAmount) ? input.rewardAmount : undefined;
  const status =
    input?.status === 'claimable' || input?.status === 'pending-order' || input?.status === 'claimed'
      ? input.status
      : 'pending-order';

  return {
    id: input?.id ?? createAccountId(`invite_${index}`),
    nickname: typeof input?.nickname === 'string' && input.nickname.trim() ? input.nickname : `好友${index + 1}`,
    description: typeof input?.description === 'string' && input.description.trim() ? input.description : '未下单',
    rewardAmount: normalizedRewardAmount,
    status,
  };
}

/**
 * 规范化邀请好友数据。
 */
function mergeInviteProgram(input?: Partial<AccountInviteProgram> | null): AccountInviteProgram {
  const defaultProgram = DEFAULT_PROFILE.inviteProgram;
  const records = Array.isArray(input?.records)
    ? input.records.map((record, index) => mergeInviteRecord(record, index))
    : defaultProgram.records;

  return {
    inviteCode: normalizeInviteCode(input?.inviteCode ?? defaultProgram.inviteCode) || defaultProgram.inviteCode,
    submittedInviteCode: normalizeInviteCode(input?.submittedInviteCode ?? defaultProgram.submittedInviteCode),
    invitedCount: typeof input?.invitedCount === 'number' ? input.invitedCount : defaultProgram.invitedCount,
    orderedCount: typeof input?.orderedCount === 'number' ? input.orderedCount : defaultProgram.orderedCount,
    earnedAllowance:
      typeof input?.earnedAllowance === 'number' ? input.earnedAllowance : defaultProgram.earnedAllowance,
    withdrawableAllowance:
      typeof input?.withdrawableAllowance === 'number'
        ? input.withdrawableAllowance
        : defaultProgram.withdrawableAllowance,
    records,
  };
}

/**
 * 合并本地存储数据，保证字段完整。
 */
function mergeAccountProfile(input?: Partial<AccountProfile> | null): AccountProfile {
  return {
    ...DEFAULT_PROFILE,
    ...input,
    avatarUrl: typeof input?.avatarUrl === 'string' ? input.avatarUrl.trim() : DEFAULT_PROFILE.avatarUrl,
    countryId: typeof input?.countryId === 'string' ? input.countryId.trim() : DEFAULT_PROFILE.countryId,
    phone: normalizePhoneNumber(input?.phone ?? DEFAULT_PROFILE.phone),
    loginMethod: input?.loginMethod ?? DEFAULT_PROFILE.loginMethod,
    wechatOpenId: typeof input?.wechatOpenId === 'string' ? input.wechatOpenId.trim() || undefined : undefined,
    addresses: normalizeAddresses(Array.isArray(input?.addresses) ? input.addresses : DEFAULT_PROFILE.addresses),
    coupons: Array.isArray(input?.coupons) ? input.coupons : DEFAULT_PROFILE.coupons,
    inviteProgram: mergeInviteProgram(input?.inviteProgram),
  };
}

/**
 * 只有微信登录且用户详情没有手机号时，才允许进入手机号绑定流程。
 */
export function canBindWechatPhone(profile?: Partial<AccountProfile> | null) {
  return Boolean(
    profile?.isLoggedIn &&
      profile.loginMethod === 'wechat' &&
      !normalizePhoneNumber(profile.phone ?? '')
  );
}

function toRemoteUserProfilePatch(next: AccountProfile, current: AccountProfile) {
  const payload: AppUserMinBean = {};
  const normalizedNickname = next.nickname.trim();
  const normalizedAvatarUrl = next.avatarUrl.trim();

  if (normalizedNickname && normalizedNickname !== current.nickname.trim()) {
    payload.userName = normalizedNickname;
  }

  if (normalizedAvatarUrl && normalizedAvatarUrl !== current.avatarUrl.trim()) {
    payload.userImg = normalizedAvatarUrl;
  }

  return Object.keys(payload).length > 0 ? payload : null;
}

async function syncRemoteUserProfile(next: AccountProfile, current: AccountProfile) {
  const payload = toRemoteUserProfilePatch(next, current);

  if (!payload) {
    return;
  }

  const result = await userApi.update(payload);
  unwrapApiResult(result, {
    allowEmpty: true,
    fallbackMessage: '更新用户资料失败。',
  });
}

async function readStoredAccountProfile() {
  const raw = await AsyncStorage.getItem(ACCOUNT_PROFILE_STORAGE_KEY);

  if (!raw) {
    return DEFAULT_PROFILE;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<AccountProfile>;
    return mergeAccountProfile(parsed);
  } catch {
    return DEFAULT_PROFILE;
  }
}

async function fetchRemoteAddresses(userId?: string) {
  const result = await userAddressApi.findAllBySearch({
    pageNum: 1,
    pageSize: 200,
    userId: toApiId(userId),
  });
  const payload = unwrapApiResult<unknown>(result, {
    allowEmpty: true,
    fallbackMessage: '获取地址列表失败。',
  });
  const remoteList = extractRemoteAddressList(payload);

  return remoteList.map((item) => mapRemoteAddress(item));
}

async function withRemoteAddresses(profile: AccountProfile) {
  try {
    const remoteAddresses = await fetchRemoteAddresses(profile.userId);
    const addresses = normalizeAddresses(remoteAddresses);

    return mergeAccountProfile({
      ...profile,
      addresses,
    });
  } catch {
    // 地址同步不阻塞登录态恢复，失败时沿用本地地址。
    return profile;
  }
}

let accountProfileRequest: Promise<AccountProfile> | null = null;
let accountProfileCache: AccountProfile | null = null;
let accountSessionGeneration = 0;

function invalidateAccountRequests() {
  accountSessionGeneration += 1;
  accountProfileRequest = null;
  accountAddressesRequest = null;
  accountProfileCache = null;
}

export async function cancelAccountLogin() {
  invalidateAccountRequests();
  cancelGuestDiyLogin();
  if (!isDiyDraftSessionReady()) await endAccountSession();
}

export async function initializeAccountDraftSession() {
  let profile = await readStoredAccountProfile();
  if (getAccessToken() && !profile.userId) profile = await loadAccountProfile({ force: true });
  if (getAccessToken() && !profile.userId) throw new Error('无法确认账号身份，请重新登录');
  await switchDiyDraftAccount(getAccessToken() ? profile.userId : undefined);
}

/** 登录失效与主动退出共用本地会话清理，草稿文件保留。 */
export async function endAccountSession(options?: { preserveGuestIntent?: boolean }) {
  invalidateAccountRequests();
  if (!options?.preserveGuestIntent) cancelGuestDiyLogin();
  resetCutoutSession();
  clearPreviewSessions();
  setLatestLoginReturnTo('/home');
  const switched = switchDiyDraftAccount(undefined, { adoptGuest: options?.preserveGuestIntent });
  await clearAuthTokens();
  await switched;
  return saveAccountProfile(mergeAccountProfile());
}

/**
 * 读取账号原型数据。
 *
 * 用户资料在 App 运行期间基本不变，且任何变更都会经 saveAccountProfile 写入并广播，
 * 因此命中内存缓存时直接返回，避免每个页面首次进入都请求一次 getUserInfo；
 * 需要强制拉取时传 `{ force: true }`。
 *
 * 同时做在途请求合并：页面挂载与聚焦几乎同时触发时，后续调用复用同一个 Promise。
 */
export async function loadAccountProfile(options?: { force?: boolean }) {
  // token 已被清除（登录失效）时不能使用缓存，否则会残留“已登录”状态。
  if (!options?.force && accountProfileCache && getAccessToken()) {
    return accountProfileCache;
  }

  if (accountProfileRequest) {
    return accountProfileRequest;
  }

  const task = fetchAccountProfile().finally(() => {
    if (accountProfileRequest === task) accountProfileRequest = null;
  });
  accountProfileRequest = task;
  return task;
}

async function fetchAccountProfile(): Promise<AccountProfile> {
  const generation = accountSessionGeneration;
  const localProfile = await readStoredAccountProfile();
  if (generation !== accountSessionGeneration) return accountProfileCache ?? mergeAccountProfile();
  const accessToken = getAccessToken();

  if (!accessToken) {
    const nextProfile = mergeAccountProfile({
      ...localProfile,
      isLoggedIn: false,
      wechatBound: false,
      loginMethod: 'unknown',
      wechatOpenId: undefined,
    });

    if (nextProfile.isLoggedIn !== localProfile.isLoggedIn) {
      await saveAccountProfile(nextProfile);
    }

    return nextProfile;
  }

  try {
    const result = await authApi.getUserInfo({
      skipAuthRefresh: true,
    });
    const payload = assertApiResult(result, '获取用户信息失败。').data;
    const nextProfile = mergeAccountProfile({
      ...localProfile,
      ...(payload && typeof payload === 'object'
        ? mapRemoteProfile(payload as RemoteUserPayload, localProfile)
        : {
            isLoggedIn: true,
          }),
    });
    // 地址列表与账号信息解耦：只有地址相关页面按需调用 loadAccountAddresses。
    // 否则每个使用 useAccountProfile 的页面都会多请求一次地址接口。
    if (generation !== accountSessionGeneration) return accountProfileCache ?? mergeAccountProfile();
    if (!getAccessToken()) {
      // 请求期间登录态可能已被清除（用户主动退出登录/注销，或拦截器判定登录失效）。
      // 此时不能把“已登录”资料写回本地与内存缓存，否则页面会重新显示为已登录。
      const signedOutProfile = mergeAccountProfile({
        ...nextProfile,
        isLoggedIn: false,
        wechatBound: false,
        loginMethod: 'unknown',
        wechatOpenId: undefined,
      });

      await saveAccountProfile(signedOutProfile);
      return signedOutProfile;
    }

    await saveAccountProfile(nextProfile);
    void syncCutoutCount();
    return nextProfile;
  } catch (error) {
    if (generation !== accountSessionGeneration) return accountProfileCache ?? mergeAccountProfile();
    if (error instanceof ApiError && (error.isNetworkError || error.isTimeout)) {
      return mergeAccountProfile({
        ...localProfile,
        isLoggedIn: true,
      });
    }

    return endAccountSession();
  }
}

let accountAddressesRequest: Promise<AccountProfile> | null = null;

/**
 * 同步收货地址列表到账号资料。
 * 地址只被地址管理、地址表单与订单确认页消费，因此从账号信息加载中拆出按需调用；
 * 地址变更类操作（新增/编辑/删除/设默认）内部已各自同步并广播，不需要重复调用。
 * 同一时刻只保留一次在途请求，避免页面挂载与聚焦同时触发时重复请求地址接口。
 */
export async function loadAccountAddresses() {
  if (accountAddressesRequest) {
    return accountAddressesRequest;
  }

  const task = fetchAccountAddresses().finally(() => {
    if (accountAddressesRequest === task) accountAddressesRequest = null;
  });
  accountAddressesRequest = task;
  return task;
}

async function fetchAccountAddresses(): Promise<AccountProfile> {
  const generation = accountSessionGeneration;
  const current = await readStoredAccountProfile();
  if (generation !== accountSessionGeneration) return accountProfileCache ?? mergeAccountProfile();

  if (!getAccessToken()) {
    return current;
  }

  const syncedProfile = await withRemoteAddresses(current);

  if (syncedProfile !== current) {
    // 请求期间登录态可能已被清除（用户退出登录/注销），此时不能把账号地址写回。
    if (!getAccessToken() || generation !== accountSessionGeneration) {
      return accountProfileCache ?? mergeAccountProfile();
    }

    await saveAccountProfile(syncedProfile);
  }

  return syncedProfile;
}

/**
 * 保存账号原型数据。
 */
export async function saveAccountProfile(profile: AccountProfile) {
  if (!getAccessToken() && profile.userId) profile = mergeAccountProfile();
  if (profile.isLoggedIn && (!getAccessToken() ||
    (accountProfileCache?.isLoggedIn && accountProfileCache.userId !== profile.userId))) {
    return accountProfileCache ?? mergeAccountProfile();
  }
  // 持久化即最新：同步内存缓存，后续读取无需再请求用户信息接口。
  accountProfileCache = profile;
  await AsyncStorage.setItem(ACCOUNT_PROFILE_STORAGE_KEY, JSON.stringify(profile));
  notifyAccountProfileUpdated(profile);
  return profile;
}

/**
 * 更新账号原型数据。
 */
export async function updateAccountProfile(
  updater: Partial<AccountProfile> | ((current: AccountProfile) => AccountProfile)
) {
  const current = await readStoredAccountProfile();
  const next = mergeAccountProfile(
    typeof updater === 'function' ? updater(current) : mergeAccountProfile({ ...current, ...updater })
  );

  if (next.isLoggedIn && getAccessToken()) {
    try {
      await syncRemoteUserProfile(next, current);
    } catch (error) {
      if (!shouldFallbackToLocal(error)) {
        throw error;
      }
    }
  }

  await saveAccountProfile(next);
  return next;
}

/**
 * 请求短信验证码。
 */
export async function requestSmsLoginCode(phone: string, options?: { requireAuth?: boolean }) {
  const normalized = normalizePhoneNumber(phone);

  if (normalized.length !== 11) {
    throw new Error('请输入正确的手机号');
  }

  debugSms('sendSmsCode request', {
    phone: normalized,
  });

  let result;
  try {
    result = await authApi.sendSmsCode(
      {
        phone: normalized,
      },
      options?.requireAuth
        ? {
            skipAuthRefresh: true,
          }
        : {
            skipAuth: true,
            skipAuthRefresh: true,
          }
    );
  } catch (error) {
    debugSms('sendSmsCode transport error', error instanceof Error ? error.message : error);
    throw error;
  }

  debugSms('sendSmsCode response', result);

  unwrapApiResult(result, {
    allowEmpty: true,
    fallbackMessage: '验证码发送失败。',
  });

  return normalized;
}

async function syncProfileAfterLogin(loginData?: LoginVO, seedProfile?: Partial<AccountProfile>, requestGeneration = accountSessionGeneration) {
  if (requestGeneration !== accountSessionGeneration) throw new Error('登录已取消，请重试');
  try {
    return await syncProfileAfterLoginInternal(loginData, seedProfile);
  } catch (error) {
    // 失败不能留下 token + 上一账号快照；保留本次游客选择供重试。
    if (getAccessToken() === loginData?.token?.trim()) await endAccountSession({ preserveGuestIntent: true });
    throw error;
  }
}

async function syncProfileAfterLoginInternal(loginData?: LoginVO, seedProfile?: Partial<AccountProfile>) {
  const accessToken = loginData?.token?.trim() ?? '';

  if (!accessToken) {
    throw new Error('登录失败：后端未返回 token。');
  }

  invalidateAccountRequests();
  suspendDiyDraftSession();
  resetCutoutSession();
  clearPreviewSessions();
  const generation = accountSessionGeneration;
  await clearAuthTokens();
  await setAuthTokens({
    accessToken,
    refreshToken: loginData?.refreshToken ?? null,
  });

  let nextProfile = mergeAccountProfile({
    ...DEFAULT_PROFILE,
    ...mapRemoteProfile((loginData ?? {}) as RemoteUserPayload),
    ...seedProfile,
  });
  try {
    const userInfoResult = await authApi.getUserInfo({
      skipAuthRefresh: true,
    });
    const userInfoData = assertApiResult(userInfoResult).data;

    if (userInfoData && typeof userInfoData === 'object') {
      nextProfile = mergeAccountProfile({
        ...nextProfile,
        ...mapRemoteProfile(userInfoData as RemoteUserPayload, nextProfile),
      });
    }
  } catch (error) {
    if (!(error instanceof ApiError && (error.isNetworkError || error.isTimeout))) {
      throw error;
    }
  }

  if (generation !== accountSessionGeneration || !getAccessToken()) throw new Error('登录会话已结束，请重试');
  if (!nextProfile.userId) {
    throw new Error('登录失败：无法确认账号身份，草稿已保留');
  }
  await resetMaterialCopyrightConsent();
  // 先落盘身份但不广播登录完成；工作区恢复时不得读到上个账号资料。
  await AsyncStorage.setItem(ACCOUNT_PROFILE_STORAGE_KEY, JSON.stringify(nextProfile));
  accountProfileCache = nextProfile;
  await switchDiyDraftAccount(nextProfile.userId, { adoptGuest: true });
  if (generation !== accountSessionGeneration || !getAccessToken()) throw new Error('登录会话已结束，请重试');
  await saveAccountProfile(nextProfile);
  void syncCutoutCount();
  return nextProfile;
}

/**
 * 使用短信验证码登录。
 */
export async function loginWithSmsCode(phone: string, smsCode: string) {
  const requestGeneration = accountSessionGeneration;
  const normalizedPhone = normalizePhoneNumber(phone);
  const normalizedSmsCode = smsCode.trim();

  if (normalizedPhone.length !== 11) {
    throw new Error('请输入正确的手机号');
  }

  if (!normalizedSmsCode) {
    throw new Error('请输入验证码');
  }

  debugSms('loginBySms request', {
    phone: normalizedPhone,
    smsCode: normalizedSmsCode,
  });

  let loginResult;
  try {
    loginResult = await authApi.loginBySms(
      {
        phone: normalizedPhone,
        smsCode: normalizedSmsCode,
      },
      {
        skipAuth: true,
        skipAuthRefresh: true,
      }
    );
  } catch (error) {
    debugSms('loginBySms transport error', error instanceof Error ? error.message : error);
    throw error;
  }

  debugSms('loginBySms response', loginResult);

  const loginData = unwrapApiResult<LoginVO>(loginResult, {
    fallbackMessage: '登录失败。',
  });

  return syncProfileAfterLogin(loginData, {
    phone: normalizedPhone,
    loginMethod: 'sms',
  }, requestGeneration);
}

/**
 * 使用微信授权码登录。
 */
export async function loginWithWechatAuth(code: string) {
  const requestGeneration = accountSessionGeneration;
  const normalizedCode = code.trim();

  if (!normalizedCode) {
    throw new Error('微信登录失败：缺少授权码。');
  }

  const loginResult = await authApi.loginByWechat(
    {
      code: normalizedCode,
    },
    {
      skipAuth: true,
      skipAuthRefresh: true,
      allowBusinessError: true,
    }
  );
  if (isWechatPhoneUnboundCode(loginResult?.code)) {
    const openId = readDeepString(loginResult, ['openId', 'wechatOpenId', 'applyOpenId']);

    if (!openId) {
      throw new Error('微信登录需要绑定手机号，但后端未返回 openId。');
    }

    throw new WechatPhoneUnboundError(openId, loginResult.msg?.trim());
  }

  const loginData = unwrapApiResult<LoginVO>(loginResult, {
    fallbackMessage: '微信登录失败。',
  });

  return syncProfileAfterLogin(loginData, {
    loginMethod: 'wechat',
  }, requestGeneration);
}

/**
 * 使用阿里云一键登录 token 完成登录。
 */
export async function loginWithOneTap() {
  const requestGeneration = accountSessionGeneration;
  const tokenPayload = await requestOneTapAccessToken();
  const loginResult = await authApi.oneClickLogin(
    {
      accessToken: tokenPayload.accessToken,
    },
    {
      skipAuth: true,
      skipAuthRefresh: true,
    }
  );
  const loginData = unwrapApiResult<LoginVO>(loginResult, {
    fallbackMessage: '一键登录失败。',
  });

  return syncProfileAfterLogin(loginData, {
    phone: normalizePhoneNumber(tokenPayload.maskedPhone ?? ''),
    loginMethod: 'one-tap',
  }, requestGeneration);
}

/**
 * 微信登录返回未绑定手机号后，使用 openId + 手机验证码完成绑定，并保存返回 token。
 */
export async function bindWechatPhoneAndLogin(openId: string, phone: string, smsCode: string) {
  const requestGeneration = accountSessionGeneration;
  const normalizedOpenId = openId.trim();
  const normalizedPhone = normalizePhoneNumber(phone);
  const normalizedSmsCode = smsCode.trim();

  if (!normalizedOpenId) {
    throw new Error('微信绑定失败：缺少 openId。');
  }

  if (normalizedPhone.length !== 11) {
    throw new Error('请输入正确的手机号');
  }

  if (!normalizedSmsCode) {
    throw new Error('请输入验证码');
  }

  const bindResult = await authApi.bindPhone(
    {
      openId: normalizedOpenId,
      phone: normalizedPhone,
      smsCode: normalizedSmsCode,
    },
    {
      skipAuth: true,
      skipAuthRefresh: true,
      allowBusinessError: true,
    }
  );
  const loginData = unwrapApiResult<LoginVO>(bindResult, {
    fallbackMessage: '绑定手机号失败。',
  });

  return syncProfileAfterLogin(loginData, {
    phone: normalizedPhone,
    loginMethod: 'wechat',
    wechatBound: true,
    wechatOpenId: normalizedOpenId,
  }, requestGeneration);
}

/**
 * 退出登录。
 */
export async function logoutAccount() {
  const token = getAccessToken();
  // 先结束本地会话；远端退出失败不影响首页和草稿隔离。
  const next = await endAccountSession();
  if (token) {
    void authApi.logout({ skipAuthRefresh: true, skipAuth: true,
      headers: { Authorization: token }, allowBusinessError: true }).catch(() => undefined);
  }
  return next;
}

/**
 * 修改通知类设置。
 */
export async function updateAccountPreferences(input: {
  notificationsEnabled?: boolean;
  personalizedRecommendationEnabled?: boolean;
}) {
  return updateAccountProfile((current) => ({
    ...current,
    ...input,
  }));
}

/**
 * 提交朋友邀请码。
 */
export async function submitFriendInviteCode(code: string) {
  const normalized = normalizeInviteCode(code);

  return updateAccountProfile((current) => ({
    ...current,
    inviteProgram: {
      ...current.inviteProgram,
      submittedInviteCode: normalized,
    },
  }));
}

/**
 * 将邀请记录标记为已领取。
 */
export async function claimInviteAllowance(recordId: string) {
  return updateAccountProfile((current) => ({
    ...current,
    inviteProgram: {
      ...current.inviteProgram,
      records: current.inviteProgram.records.map((record) =>
        record.id === recordId && record.status === 'claimable'
          ? {
              ...record,
              status: 'claimed',
            }
          : record
      ),
    },
  }));
}

/**
 * 切换微信绑定状态。
 */
export async function setWechatBinding(
  bound: boolean,
  authPayload?: {
    code?: string;
  }
) {
  if (!bound) {
    throw new Error('暂不支持解除微信绑定，请联系客服处理。');
  }

  if (!getAccessToken()) {
    throw new Error('请先登录后再绑定微信。');
  }

  const code = authPayload?.code?.trim();

  if (!code) {
    throw new Error('微信绑定失败：缺少 code。');
  }

  try {
    const result = await authApi.bindWechat(
      {
        code,
      },
      {
        skipAuthRefresh: true,
      }
    );

    unwrapApiResult(result, {
      allowEmpty: true,
      fallbackMessage: '微信绑定失败。',
    });
  } catch (error) {
    if (shouldFallbackToLocal(error)) {
      throw new Error('网络异常，微信绑定未完成，请稍后重试。');
    }

    throw error;
  }

  return updateAccountProfile((current) => ({
    ...current,
    wechatBound: true,
  }));
}

async function setDefaultAddressLocal(addressId: string) {
  return updateAccountProfile((current) => ({
    ...current,
    addresses: normalizeAddresses(
      current.addresses.map((address) => ({
        ...address,
        isDefault: address.id === addressId,
      }))
    ),
  }));
}

/**
 * 设置默认地址。
 */
export async function setDefaultAddress(addressId: string) {
  if (!getAccessToken()) {
    return setDefaultAddressLocal(addressId);
  }

  try {
    const current = await readStoredAccountProfile();
    const remoteAddresses = await fetchRemoteAddresses(current.userId);

    if (!remoteAddresses.length || !remoteAddresses.some((address) => address.id === addressId)) {
      return setDefaultAddressLocal(addressId);
    }

    const nextAddresses = normalizeAddresses(
      remoteAddresses.map((address) => ({
        ...address,
        isDefault: address.id === addressId,
      }))
    );

    for (const address of nextAddresses) {
      const payload = toRemoteAddressPayload(toAddressInput(address), {
        pkId: address.id,
        userId: current.userId,
        countryId: current.countryId,
      });
      await userAddressApi.update(payload);
    }

    return loadAccountAddresses();
  } catch (error) {
    if (shouldFallbackToLocal(error)) {
      return setDefaultAddressLocal(addressId);
    }

    throw error;
  }
}

/**
 * 新增一个示例地址，便于在原型里验证交互。
 */
export async function appendMockAddress() {
  return updateAccountProfile((current) => {
    const nextIndex = current.addresses.length + 1;
    const nextAddress: AccountAddress = {
      id: createAccountId('address'),
      region: '广东省 深圳市 南山区',
      addressLine: `创新大道${nextIndex}号A栋${300 + nextIndex}室`,
      recipientName: `收件人${nextIndex}`,
      phone: `1390000${String(1000 + nextIndex).slice(-4)}`,
      clipboardText: '',
      isDefault: false,
    };

    return {
      ...current,
      addresses: normalizeAddresses([...current.addresses, nextAddress]),
    };
  });
}

async function addAccountAddressLocal(input: AccountAddressInput) {
  const normalizedInput = normalizeAddressInput(input);

  return updateAccountProfile((current) => {
    const nextAddress = mergeAccountAddress({
      ...normalizedInput,
      id: createAccountId('address'),
    });

    const nextAddresses = normalizedInput.isDefault
      ? current.addresses.map((address) => ({ ...address, isDefault: false })).concat(nextAddress)
      : current.addresses.concat(nextAddress);

    return {
      ...current,
      addresses: normalizeAddresses(nextAddresses),
    };
  });
}

/**
 * 新增收货地址。
 */
export async function addAccountAddress(input: AccountAddressInput) {
  if (!getAccessToken()) {
    return addAccountAddressLocal(input);
  }

  try {
    const current = await readStoredAccountProfile();
    const payload = toRemoteAddressPayload(input, {
      userId: current.userId,
      countryId: current.countryId,
    });
    await userAddressApi.save(payload);
    return loadAccountAddresses();
  } catch (error) {
    if (shouldFallbackToLocal(error)) {
      return addAccountAddressLocal(input);
    }

    throw error;
  }
}

/**
 * 返回当前账号专属的本地存储命名空间。
 * 订单缓存等账号数据必须使用该 scope，避免多个账号共用同一份本地数据。
 */
export async function getCurrentAccountStorageScope() {
  const accessToken = getAccessToken();

  if (!accessToken) {
    return 'guest';
  }

  const profile = await readStoredAccountProfile();
  const stableAccountId = profile.userId || profile.phone;

  if (stableAccountId) {
    return `user-${sanitizeAccountStorageToken(stableAccountId)}`;
  }

  throw new Error('当前账号缺少 userId 或手机号，无法访问账号本地数据。');
}

/**
 * 服务端地址解析：输入粘贴文本，返回结构化地址字段。
 */
export async function parseAddressByServer(addressText: string) {
  const normalizedText = addressText.trim();

  if (!normalizedText) {
    return null;
  }

  const result = await userAddressApi.addressParse(
    {
      addressText: normalizedText,
    },
    {
      skipAuthRefresh: true,
      allowBusinessError: true,
    }
  );
  const payload = unwrapApiResult(result, {
    fallbackMessage: '地址解析失败，请稍后重试。',
  });

  if (!payload || typeof payload !== 'object') {
    throw new Error('地址解析失败，请检查粘贴内容后重试。');
  }

  const parsedAddress = mapRemoteAddress(payload as RemoteAddressPayload);

  if (
    !parsedAddress.recipientName ||
    parsedAddress.phone.length !== 11 ||
    !parsedAddress.region ||
    !parsedAddress.addressLine
  ) {
    throw new Error('地址解析失败，请检查粘贴内容后重试。');
  }

  return parsedAddress;
}

async function updateAccountAddressLocal(addressId: string, input: AccountAddressInput) {
  const normalizedInput = normalizeAddressInput(input);

  return updateAccountProfile((current) => {
    const nextAddresses = current.addresses.map((address) =>
      address.id === addressId
        ? mergeAccountAddress({
            ...address,
            ...normalizedInput,
            id: address.id,
          })
        : {
            ...address,
            isDefault: normalizedInput.isDefault ? false : address.isDefault,
          }
    );

    return {
      ...current,
      addresses: normalizeAddresses(nextAddresses),
    };
  });
}

/**
 * 更新收货地址。
 */
export async function updateAccountAddress(addressId: string, input: AccountAddressInput) {
  if (!getAccessToken()) {
    return updateAccountAddressLocal(addressId, input);
  }

  try {
    const current = await readStoredAccountProfile();
    const payload = toRemoteAddressPayload(input, {
      pkId: addressId,
      userId: current.userId,
      countryId: current.countryId,
    });
    await userAddressApi.update(payload);
    return loadAccountAddresses();
  } catch (error) {
    if (shouldFallbackToLocal(error)) {
      return updateAccountAddressLocal(addressId, input);
    }

    throw error;
  }
}

async function deleteAccountAddressLocal(addressId: string) {
  return updateAccountProfile((current) => {
    const nextAddresses = current.addresses.filter((address) => address.id !== addressId);

    return {
      ...current,
      addresses: normalizeAddresses(nextAddresses),
    };
  });
}

/**
 * 删除收货地址。
 */
export async function deleteAccountAddress(addressId: string) {
  if (!getAccessToken()) {
    return deleteAccountAddressLocal(addressId);
  }

  try {
    const pkId = toApiId(addressId);

    if (pkId === undefined) {
      return deleteAccountAddressLocal(addressId);
    }

    await userAddressApi.deleteById(pkId);
    return loadAccountAddresses();
  } catch (error) {
    if (shouldFallbackToLocal(error)) {
      return deleteAccountAddressLocal(addressId);
    }

    throw error;
  }
}

/**
 * 注销账号。后端确认成功后清理账号级本地数据，保留设备级模型缓存。
 */
export async function deleteAccount() {
  if (!getAccessToken()) {
    throw new Error('登录已失效，请重新登录后再试。');
  }

  const result = await authApi.userOff({
    skipAuthRefresh: true,
  });
  assertApiResult(result, '注销失败，请稍后重试。');

  invalidateAccountRequests();
  await clearAccountLocalData();
  await endAccountSession();

  const next = mergeAccountProfile();
  // 与退出登录一致：必须走 saveAccountProfile，否则内存缓存会残留注销前的已登录资料。
  await saveAccountProfile(next);
  return next;
}
