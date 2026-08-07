import { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { MinePageShell, MinePrimaryButton } from '@/components/mine';
import { AlignedTextInput } from '@/components/ui/aligned-text-input';
import { maskPhoneNumber, normalizePhoneNumber, useAccountProfile } from '@/features/account';
import { callServicePhone, DEFAULT_SERVICE_PHONE, loadGeneralSetting } from '@/features/general-setting';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

const SMS_CODE_LENGTH = 6;

/**
 * 更换手机号第一步：校验旧手机号。
 */
export function SetPhoneVerifyScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const params = useLocalSearchParams<{ phone?: string | string[] }>();
  const { profile, loading, refresh, requestSmsCode } = useAccountProfile();
  const { showToast } = useTransientToast();
  const [code, setCode] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [servicePhone, setServicePhone] = useState(DEFAULT_SERVICE_PHONE);
  const routePhone = useMemo(
    () => normalizePhoneNumber(Array.isArray(params.phone) ? params.phone[0] ?? '' : params.phone ?? ''),
    [params.phone]
  );
  const currentPhone = routePhone || normalizePhoneNumber(profile?.phone ?? '');

  useEffect(() => {
    if (countdown <= 0) {
      return;
    }

    const timer = setTimeout(() => setCountdown((current) => current - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  useEffect(() => {
    let cancelled = false;

    const hydrateGeneralSetting = async () => {
      try {
        const setting = await loadGeneralSetting();

        if (!cancelled && setting.servicePhone) {
          setServicePhone(setting.servicePhone);
        }
      } catch {
        if (!cancelled) {
          setServicePhone(DEFAULT_SERVICE_PHONE);
        }
      }
    };

    void hydrateGeneralSetting();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSendCode = async () => {
    if (countdown > 0 || loading) {
      return;
    }

    let phone = currentPhone;

    if (phone.length !== 11) {
      const nextProfile = await refresh({ silent: true });
      phone = normalizePhoneNumber(nextProfile?.phone ?? '');
    }

    if (phone.length !== 11) {
      showToast('账号信息加载中，请稍后重试');
      return;
    }

    try {
      await requestSmsCode(phone, { requireAuth: true });
      setCountdown(56);
      showToast('验证码已发送');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '验证码发送失败，请稍后再试');
    }
  };

  const handleNext = () => {
    if (code.length < SMS_CODE_LENGTH) {
      showToast('请输入验证码');
      return;
    }

    router.push('/mine-set-phone');
  };

  const handleCallServicePhone = () => {
    void callServicePhone(servicePhone).catch((error) => {
      showToast(error instanceof Error ? error.message : '暂时无法拨打客服电话');
    });
  };

  return (
    <>
      <MinePageShell
        title="设置手机号"
        onBack={() => router.back()}
        scrollable={false}
        footer={<MinePrimaryButton label="下一步" onPress={handleNext} disabled={code.length < SMS_CODE_LENGTH} />}>
        <View style={{ paddingTop: scaleSize(26) }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(14),
              fontWeight: '600',
            }}>
            当前手机号：{maskPhoneNumber(currentPhone)}
          </Text>

          <View
            style={{
              marginTop: scaleSize(22),
              borderRadius: scaleSize(8),
              backgroundColor: '#FFFFFF',
              paddingHorizontal: scaleSize(18),
              flexDirection: 'row',
              alignItems: 'center',
            }}>
            <AlignedTextInput
              keyboardType="number-pad"
              maxLength={6}
              onChangeText={setCode}
              placeholder="请输入验证码"
              placeholderTextColor="#BCBCBC"
              style={{
                flex: 1,
                height: scaleSize(56),
                color: '#222222',
                fontSize: scaleSize(13),
              }}
              value={code}
            />

            <Pressable disabled={countdown > 0 || loading} onPress={() => void handleSendCode()}>
              <Text
                style={{
                  color: countdown > 0 || loading ? '#B6B6B6' : '#222222',
                  fontSize: scaleSize(13),
                  fontWeight: '500',
                  textDecorationLine: countdown > 0 ? 'underline': 'none'
                }}>
                {countdown > 0 ? `重新发送（${countdown}s）` : loading ? '加载中...' : '获取验证码'}
              </Text>
            </Pressable>
          </View>

          <View
            style={{
              marginTop: scaleSize(18),
              gap: scaleSize(8),
            }}>
            <Text
              style={{
                color: '#B4B4B4',
                fontSize: scaleSize(12),
              }}>
              1、新手机号需未注册过壳爱记会员。若新手机号已注册过壳爱记会员，可选择注销新手机号账号再进行更换。
            </Text>
            <Text
              style={{
                color: '#B4B4B4',
                fontSize: scaleSize(12),
              }}>
              2、若有疑问，请联系{' '}
              <Text
                accessibilityRole="link"
                onPress={handleCallServicePhone}
                style={{ color: '#777777', textDecorationLine: 'underline' }}>
                {servicePhone}
              </Text>
            </Text>
          </View>
        </View>
      </MinePageShell>
    </>
  );
}
