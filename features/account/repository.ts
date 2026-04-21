import AsyncStorage from '@react-native-async-storage/async-storage';

import type {
  AccountAddress,
  AccountAddressInput,
  AccountInviteProgram,
  AccountInviteRecord,
  AccountProfile,
} from './types';

const ACCOUNT_PROFILE_STORAGE_KEY = 'account.profile.v1';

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
  isLoggedIn: true,
  nickname: '小耳朵',
  userId: 'Y7989889',
  phone: '13700000202',
  notificationsEnabled: true,
  personalizedRecommendationEnabled: false,
  wechatBound: false,
  addresses: [
    {
      id: 'address_default',
      region: '广东省 深圳市 南山区',
      addressLine: '万象云熙B座111室',
      recipientName: '张三',
      phone: '13112341111',
      clipboardText: '',
      isDefault: true,
    },
    {
      id: 'address_second',
      region: '广东省 深圳市 南山区',
      addressLine: '万象云熙B座111室',
      recipientName: '张三',
      phone: '13112341111',
      clipboardText: '',
      isDefault: false,
    },
    {
      id: 'address_third',
      region: '广东省 深圳市 南山区',
      addressLine: '万象云熙B座111室',
      recipientName: '张三',
      phone: '13112341111',
      clipboardText: '',
      isDefault: false,
    },
  ],
  coupons: [
    {
      id: 'coupon_new_user',
      amount: 30,
      amountPrefix: '¥',
      amountLabel: '新人券',
      title: '新人注册礼',
      subtitle: '无使用门槛',
      expiryText: '23:59:59 后过期',
    },
    {
      id: 'coupon_discount',
      amount: 50,
      amountPrefix: '¥',
      amountLabel: '满减券',
      title: '商品优惠券',
      subtitle: '满299减50',
      expiryText: '23:59:59 后过期',
    },
  ],
  inviteProgram: {
    inviteCode: '1002928',
    submittedInviteCode: '',
    invitedCount: 5,
    orderedCount: 3,
    earnedAllowance: 90,
    withdrawableAllowance: 90,
    records: [
      {
        id: 'invite_record_1',
        nickname: '小张',
        description: '已完成下单',
        rewardAmount: 30,
        status: 'claimable',
      },
      {
        id: 'invite_record_2',
        nickname: '小张',
        description: '已完成下单',
        rewardAmount: 30,
        status: 'claimable',
      },
      {
        id: 'invite_record_3',
        nickname: '小张',
        description: '未下单',
        status: 'pending-order',
      },
      {
        id: 'invite_record_4',
        nickname: '小张',
        description: '未下单',
        status: 'pending-order',
      },
      {
        id: 'invite_record_5',
        nickname: '小张',
        description: '已完成下单',
        rewardAmount: 30,
        status: 'claimed',
      },
    ],
  },
};

/**
 * 邀请码归一化。
 */
export function normalizeInviteCode(code: string) {
  return code.replace(/\s+/g, '').replace(/[^0-9A-Za-z]/g, '').slice(0, 12);
}

/**
 * 合并单条地址，兼容历史数据。
 */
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
 * 规范化地址列表，保证始终只有一个默认地址。
 */
function normalizeAddresses(addresses: AccountAddress[]) {
  if (addresses.length === 0) {
    return [];
  }

  const mergedAddresses = addresses.map((address) => mergeAccountAddress(address));
  const hasDefault = mergedAddresses.some((address) => address.isDefault);

  return mergedAddresses.map((address, index) => ({
    ...address,
    isDefault: hasDefault ? address.isDefault : index === 0,
  }));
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
    phone: normalizePhoneNumber(input?.phone ?? DEFAULT_PROFILE.phone),
    addresses: normalizeAddresses(Array.isArray(input?.addresses) ? input.addresses : DEFAULT_PROFILE.addresses),
    coupons: Array.isArray(input?.coupons) ? input.coupons : DEFAULT_PROFILE.coupons,
    inviteProgram: mergeInviteProgram(input?.inviteProgram),
  };
}

/**
 * 读取账号原型数据。
 */
export async function loadAccountProfile() {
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

/**
 * 保存账号原型数据。
 */
export async function saveAccountProfile(profile: AccountProfile) {
  await AsyncStorage.setItem(ACCOUNT_PROFILE_STORAGE_KEY, JSON.stringify(profile));
  return profile;
}

/**
 * 更新账号原型数据。
 */
export async function updateAccountProfile(
  updater: Partial<AccountProfile> | ((current: AccountProfile) => AccountProfile)
) {
  const current = await loadAccountProfile();
  const next = typeof updater === 'function' ? updater(current) : mergeAccountProfile({ ...current, ...updater });
  await saveAccountProfile(next);
  return next;
}

/**
 * 直接登录当前手机号。
 */
export async function loginWithPhoneNumber(phone: string) {
  const normalized = normalizePhoneNumber(phone) || DEFAULT_PROFILE.phone;

  return updateAccountProfile((current) => ({
    ...current,
    isLoggedIn: true,
    phone: normalized,
  }));
}

/**
 * 退出登录。
 */
export async function logoutAccount() {
  return updateAccountProfile((current) => ({
    ...current,
    isLoggedIn: false,
  }));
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
 * 更新绑定手机号。
 */
export async function changeAccountPhoneNumber(phone: string) {
  const normalized = normalizePhoneNumber(phone);

  return updateAccountProfile((current) => ({
    ...current,
    phone: normalized || current.phone,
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
export async function setWechatBinding(bound: boolean) {
  return updateAccountProfile((current) => ({
    ...current,
    wechatBound: bound,
  }));
}

/**
 * 设置默认地址。
 */
export async function setDefaultAddress(addressId: string) {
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

/**
 * 新增收货地址。
 */
export async function addAccountAddress(input: AccountAddressInput) {
  return updateAccountProfile((current) => {
    const nextAddress = mergeAccountAddress({
      ...input,
      id: createAccountId('address'),
      phone: normalizePhoneNumber(input.phone),
    });

    const nextAddresses = input.isDefault
      ? current.addresses.map((address) => ({ ...address, isDefault: false })).concat(nextAddress)
      : current.addresses.concat(nextAddress);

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
  return updateAccountProfile((current) => {
    const nextAddresses = current.addresses.map((address) =>
      address.id === addressId
        ? mergeAccountAddress({
            ...address,
            ...input,
            id: address.id,
            phone: normalizePhoneNumber(input.phone),
          })
        : {
            ...address,
            isDefault: input.isDefault ? false : address.isDefault,
          }
    );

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
  return updateAccountProfile((current) => {
    const nextAddresses = current.addresses.filter((address) => address.id !== addressId);

    return {
      ...current,
      addresses: normalizeAddresses(nextAddresses),
    };
  });
}

/**
 * 账号注销后清理登录状态和敏感绑定。
 */
export async function deleteAccountPermanently() {
  return updateAccountProfile((current) => ({
    ...current,
    isLoggedIn: false,
    wechatBound: false,
  }));
}
