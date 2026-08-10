import { useEffect } from 'react';
import { useRouter } from 'expo-router';

import { canBindWechatPhone, useAccountProfile } from '@/features/account';
import { useTransientToast } from '@/hooks/use-transient-toast';

/**
 * 兼容历史路由：手机号绑定统一进入微信登录后的绑定流程。
 */
export function SetPhoneVerifyScreen() {
  const router = useRouter();
  const { loading, profile } = useAccountProfile();
  const { showToast } = useTransientToast();
  const canEnterPhoneBinding = canBindWechatPhone(profile) && Boolean(profile?.wechatOpenId);

  useEffect(() => {
    if (loading) {
      return;
    }

    if (!canEnterPhoneBinding) {
      showToast('当前账号不满足绑定手机号条件');
      router.replace('/mine-account-security');
      return;
    }

    router.replace({
      pathname: '/mine-phone-login',
      params: {
        mode: 'wechat-bind',
        openId: profile?.wechatOpenId ?? '',
        returnTo: '/mine-account-security',
      },
    });
  }, [canEnterPhoneBinding, loading, profile?.wechatOpenId, router, showToast]);

  return null;
}
