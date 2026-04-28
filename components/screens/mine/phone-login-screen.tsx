import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Image, Pressable, Text, TextInput, View } from 'react-native';

import { MinePageShell, MinePrimaryButton, MINE_LOGO_SOURCE } from '@/components/mine';
import { AppToast } from '@/components/ui/app-toast';
import { normalizePhoneNumber, useAccountProfile } from '@/features/account';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

/**
 * 其他手机号登录页。
 */
export function PhoneLoginScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const { requestSmsCode } = useAccountProfile();
  const { toastVisible, toastMessage, showToast } = useTransientToast();
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const normalizedPhone = normalizePhoneNumber(phone);

  const handleNext = async () => {
    if (submitting) {
      return;
    }

    if (normalizedPhone.length !== 11) {
      showToast('请输入正确的手机号');
      return;
    }

    try {
      setSubmitting(true);
      await requestSmsCode(normalizedPhone);
      showToast('验证码已发送');
      router.push({
        pathname: '/mine-login-code',
        params: {
          phone: normalizedPhone,
        },
      });
    } catch (error) {
      showToast(error instanceof Error ? error.message : '验证码发送失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <MinePageShell title="" onBack={() => router.back()} scrollable={false} backgroundColor="#FFFFFF">
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            paddingTop: scaleSize(44),
          }}>
          <Image
            source={MINE_LOGO_SOURCE}
            style={{
              width: scaleSize(82),
              height: scaleSize(82),
              borderRadius: scaleSize(22),
            }}
            resizeMode="contain"
          />

          <Text
            style={{
              marginTop: scaleSize(34),
              color: '#222222',
              fontSize: scaleSize(28),
              lineHeight: scaleSize(36),
              fontWeight: '700',
            }}>
            手机号登录
          </Text>

          <View
            style={{
              width: '100%',
              marginTop: scaleSize(30),
              borderRadius: scaleSize(18),
              backgroundColor: '#F8F8F8',
              paddingHorizontal: scaleSize(18),
            }}>
            <TextInput
              keyboardType="number-pad"
              maxLength={11}
              onChangeText={setPhone}
              placeholder="请输入手机号"
              placeholderTextColor="#B8B8B8"
              style={{
                height: scaleSize(58),
                color: '#222222',
                fontSize: scaleSize(18),
                lineHeight: scaleSize(24),
              }}
              value={phone}
            />
          </View>

          <View
            style={{
              width: '100%',
              marginTop: scaleSize(26),
            }}>
            <MinePrimaryButton
              label={submitting ? '发送中...' : '获取验证码'}
              onPress={() => {
                void handleNext();
              }}
              disabled={normalizedPhone.length !== 11 || submitting}
            />
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace('/mine-login')}
            style={{
              marginTop: scaleSize(20),
            }}>
            <Text
              style={{
                color: '#555555',
                fontSize: scaleSize(15),
                lineHeight: scaleSize(20),
              }}>
              返回登录方式选择
            </Text>
          </Pressable>
        </View>
      </MinePageShell>

      <AppToast visible={toastVisible} message={toastMessage} />
    </>
  );
}
