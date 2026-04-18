import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, Text, TextInput, View } from 'react-native';

import { MinePageShell, MinePrimaryButton } from '@/components/mine';
import { AppToast } from '@/components/ui/app-toast';
import { maskPhoneNumber, useAccountProfile } from '@/features/account';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

/**
 * 更换手机号第一步：校验旧手机号。
 */
export function SetPhoneVerifyScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const { profile } = useAccountProfile();
  const { toastVisible, toastMessage, showToast } = useTransientToast();
  const [code, setCode] = useState('');
  const [countdown, setCountdown] = useState(56);

  useEffect(() => {
    if (countdown <= 0) {
      return;
    }

    const timer = setTimeout(() => setCountdown((current) => current - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  const handleNext = () => {
    if (code.length < 4) {
      showToast('请输入验证码');
      return;
    }

    router.push('/mine-set-phone');
  };

  return (
    <>
      <MinePageShell
        title="设置手机号"
        onBack={() => router.back()}
        scrollable={false}
        footer={<MinePrimaryButton label="下一步" onPress={handleNext} disabled={code.length < 4} />}>
        <View style={{ paddingTop: scaleSize(26) }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(17),
              lineHeight: scaleSize(24),
              fontWeight: '600',
            }}>
            当前手机号：{maskPhoneNumber(profile?.phone ?? '')}
          </Text>

          <View
            style={{
              marginTop: scaleSize(22),
              borderRadius: scaleSize(16),
              backgroundColor: '#FFFFFF',
              paddingHorizontal: scaleSize(18),
              flexDirection: 'row',
              alignItems: 'center',
            }}>
            <TextInput
              keyboardType="number-pad"
              maxLength={6}
              onChangeText={setCode}
              placeholder="请输入验证码"
              placeholderTextColor="#BCBCBC"
              style={{
                flex: 1,
                height: scaleSize(56),
                color: '#222222',
                fontSize: scaleSize(15),
              }}
              value={code}
            />

            <Pressable onPress={() => (countdown <= 0 ? setCountdown(56) : undefined)}>
              <Text
                style={{
                  color: countdown > 0 ? '#B6B6B6' : '#222222',
                  fontSize: scaleSize(13),
                  lineHeight: scaleSize(18),
                  fontWeight: '500',
                }}>
                {countdown > 0 ? `重新发送（${countdown}s）` : '重新发送'}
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
                lineHeight: scaleSize(18),
              }}>
              1、新手机号需未注册过壳爱记会员。若新手机号已注册过壳爱记会员，可选择注销新手机号账号再进行更换。
            </Text>
            <Text
              style={{
                color: '#B4B4B4',
                fontSize: scaleSize(12),
                lineHeight: scaleSize(18),
              }}>
              2、若有疑问，请联系 400-xxx-xxxx
            </Text>
          </View>
        </View>
      </MinePageShell>

      <AppToast visible={toastVisible} message={toastMessage} />
    </>
  );
}
