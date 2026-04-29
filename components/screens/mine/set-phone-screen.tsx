import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, Text, TextInput, View } from 'react-native';

import { MinePageShell, MinePrimaryButton } from '@/components/mine';
import { AppToast } from '@/components/ui/app-toast';
import { normalizePhoneNumber, useAccountProfile } from '@/features/account';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

/**
 * 更换手机号第二步：填写新手机号。
 */
export function SetPhoneScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const { changePhoneNumber, requestSmsCode } = useAccountProfile();
  const { toastVisible, toastMessage, showToast } = useTransientToast();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [countdown, setCountdown] = useState(0);
  const normalizedPhone = normalizePhoneNumber(phone);

  useEffect(() => {
    if (countdown <= 0) {
      return;
    }

    const timer = setTimeout(() => setCountdown((current) => current - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  const handleSendCode = async () => {
    if (normalizedPhone.length !== 11) {
      showToast('请输入正确的新手机号');
      return;
    }

    try {
      await requestSmsCode(normalizedPhone);
      setCountdown(56);
      showToast('验证码已发送');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '验证码发送失败，请稍后再试');
    }
  };

  const handleSubmit = async () => {
    if (normalizedPhone.length !== 11) {
      showToast('请输入正确的新手机号');
      return;
    }

    if (code.length < 4) {
      showToast('请输入验证码');
      return;
    }

    await changePhoneNumber(normalizedPhone, code);
    router.replace('/mine-account-security');
  };

  return (
    <>
      <MinePageShell
        title="设置手机号"
        onBack={() => router.back()}
        scrollable={false}
        footer={<MinePrimaryButton label="提交" onPress={handleSubmit} disabled={normalizedPhone.length !== 11 || code.length < 4} />}>
        <View style={{ paddingTop: scaleSize(26) }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(17),
              lineHeight: scaleSize(24),
              fontWeight: '600',
            }}>
            设置新手机号
          </Text>

          <View
            style={{
              marginTop: scaleSize(22),
              borderRadius: scaleSize(16),
              backgroundColor: '#FFFFFF',
              paddingHorizontal: scaleSize(18),
            }}>
            <TextInput
              keyboardType="number-pad"
              maxLength={11}
              onChangeText={setPhone}
              placeholder="请输入新手机号"
              placeholderTextColor="#BCBCBC"
              style={{
                height: scaleSize(56),
                color: '#222222',
                fontSize: scaleSize(15),
              }}
              value={phone}
            />
          </View>

          <View
            style={{
              marginTop: scaleSize(14),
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

            <Pressable onPress={() => void handleSendCode()}>
              <Text
                style={{
                  color: countdown > 0 ? '#B6B6B6' : '#222222',
                  fontSize: scaleSize(13),
                  lineHeight: scaleSize(18),
                  fontWeight: '500',
                }}>
                {countdown > 0 ? `获取验证码（${countdown}s）` : '获取验证码'}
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
