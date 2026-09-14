import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

import type { AccountProfile } from './types';
import {
  addAccountAddress,
  appendMockAddress,
  bindWechatPhoneAndLogin,
  claimInviteAllowance,
  deleteAccount,
  deleteAccountAddress,
  loadAccountAddresses,
  loadAccountProfile,
  loginWithWechatAuth,
  loginWithOneTap,
  loginWithSmsCode,
  logoutAccount,
  requestSmsLoginCode,
  subscribeToAccountProfileUpdates,
  parseAddressByServer,
  setDefaultAddress,
  setWechatBinding,
  submitFriendInviteCode,
  updateAccountAddress,
  updateAccountPreferences,
  updateAccountProfile,
} from './repository';

/**
 * “我的”板块跨页共享状态 Hook。
 *
 * `addressesOnly`：只消费收货地址的页面（地址管理、地址表单、订单确认）使用，
 * 此时加载走 `loadAccountAddresses()`，不再为地址额外请求用户信息。
 */
export function useAccountProfile(options?: { addressesOnly?: boolean }) {
  const addressesOnly = Boolean(options?.addressesOnly);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const profileRef = useRef<AccountProfile | null>(null);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => subscribeToAccountProfileUpdates(setProfile), []);

  const refresh = useCallback(
    async (refreshOptions?: { silent?: boolean }) => {
      const shouldKeepCurrentContent = refreshOptions?.silent && profileRef.current !== null;

      if (!shouldKeepCurrentContent) {
        setLoading(true);
      }

      try {
        const nextProfile = addressesOnly
          ? await loadAccountAddresses()
          : await loadAccountProfile();
        setProfile(nextProfile);
        return nextProfile;
      } finally {
        if (!shouldKeepCurrentContent) {
          setLoading(false);
        }
      }
    },
    [addressesOnly]
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // 用户信息与地址的变更都会经 saveAccountProfile 广播给所有订阅者，
  // 因此返回页面时无需重新请求；只有首次还没有数据时才加载。
  useFocusEffect(
    useCallback(() => {
      if (profileRef.current === null) {
        void refresh();
      }
    }, [refresh])
  );

  const mutate = useCallback(
    async (runner: () => Promise<AccountProfile>) => {
      setLoading(true);

      try {
        const nextProfile = await runner();
        setProfile(nextProfile);
        return nextProfile;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const runWithLoading = useCallback(
    async <T,>(runner: () => Promise<T>) => {
      setLoading(true);

      try {
        return await runner();
      } finally {
        setLoading(false);
      }
    },
    []
  );

  return {
    profile,
    loading,
    refresh,
    requestSmsCode: (phone: string, options?: { requireAuth?: boolean }) =>
      runWithLoading(() => requestSmsLoginCode(phone, options)),
    loginBySmsCode: (phone: string, smsCode: string) => mutate(() => loginWithSmsCode(phone, smsCode)),
    loginByOneTap: () => mutate(() => loginWithOneTap()),
    loginByWechat: (code: string) => mutate(() => loginWithWechatAuth(code)),
    bindWechatPhone: (openId: string, phone: string, smsCode: string) =>
      mutate(() => bindWechatPhoneAndLogin(openId, phone, smsCode)),
    logout: () => mutate(() => logoutAccount()),
    setNotificationsEnabled: (value: boolean) =>
      mutate(() => updateAccountPreferences({ notificationsEnabled: value })),
    setPersonalizedRecommendationEnabled: (value: boolean) =>
      mutate(() => updateAccountPreferences({ personalizedRecommendationEnabled: value })),
    setWechatBound: (value: boolean, authPayload?: { code?: string }) =>
      mutate(() => setWechatBinding(value, authPayload)),
    setDefaultAddress: (addressId: string) => mutate(() => setDefaultAddress(addressId)),
    addAddress: (input: Parameters<typeof addAccountAddress>[0]) => mutate(() => addAccountAddress(input)),
    updateAddress: (addressId: string, input: Parameters<typeof addAccountAddress>[0]) =>
      mutate(() => updateAccountAddress(addressId, input)),
    deleteAddress: (addressId: string) => mutate(() => deleteAccountAddress(addressId)),
    parseAddressText: (text: string) => runWithLoading(() => parseAddressByServer(text)),
    addMockAddress: () => mutate(() => appendMockAddress()),
    submitInviteCode: (code: string) => mutate(() => submitFriendInviteCode(code)),
    claimInviteAllowance: (recordId: string) => mutate(() => claimInviteAllowance(recordId)),
    updateProfile: (updater: Parameters<typeof updateAccountProfile>[0]) =>
      mutate(() => updateAccountProfile(updater)),
    deleteAccount: () => mutate(() => deleteAccount()),
  };
}
