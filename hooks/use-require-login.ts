import { useCallback } from 'react';
import { useRouter } from 'expo-router';

import { getAccessToken } from '@/api';
import { setLatestLoginReturnTo } from '@/features/account/login-return-to';

/**
 * 统一登录门禁：未登录时跳转登录页，并返回 false。
 */
export function useRequireLogin() {
  const router = useRouter();

  return useCallback((returnTo?: string) => {
    if (getAccessToken()) {
      return true;
    }

    setLatestLoginReturnTo(returnTo);
    router.push({
      pathname: '/mine-login',
      params: returnTo ? { returnTo } : {},
    });
    return false;
  }, [router]);
}
