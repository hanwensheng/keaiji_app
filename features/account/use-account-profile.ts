import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

import type { AccountProfile } from './types';
import {
  addAccountAddress,
  appendMockAddress,
  bindWechatPhoneAndLogin,
  cancelAccountDeletion,
  changeAccountPhoneNumber,
  claimInviteAllowance,
  deleteAccountAddress,
  loadAccountProfile,
  loginWithWechatAuth,
  loginWithOneTap,
  loginWithSmsCode,
  logoutAccount,
  requestSmsLoginCode,
  requestAccountDeletion,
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
 */
export function useAccountProfile() {
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const profileRef = useRef<AccountProfile | null>(null);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => subscribeToAccountProfileUpdates(setProfile), []);

  const refresh = useCallback(async (options?: { silent?: boolean }) => {
    const shouldKeepCurrentContent = options?.silent && profileRef.current !== null;

    if (!shouldKeepCurrentContent) {
      setLoading(true);
    }

    try {
      const nextProfile = await loadAccountProfile();
      setProfile(nextProfile);
      return nextProfile;
    } finally {
      if (!shouldKeepCurrentContent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useFocusEffect(
    useCallback(() => {
      void refresh({ silent: true });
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
    changePhoneNumber: (phone: string, smsCode?: string) => mutate(() => changeAccountPhoneNumber(phone, smsCode)),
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
    requestAccountDeletion: () => mutate(() => requestAccountDeletion()),
    cancelAccountDeletion: () => mutate(() => cancelAccountDeletion()),
  };
}
