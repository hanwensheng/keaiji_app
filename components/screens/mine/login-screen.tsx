import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Image, Pressable, Text, View } from 'react-native';

import { MineCheckbox, MinePageShell, MinePrimaryButton, MINE_LOGO_SOURCE, MineWechatIcon } from '@/components/mine';
import { AppToast } from '@/components/ui/app-toast';
import { maskPhoneNumber, useAccountProfile } from '@/features/account';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

/**
 * 登录入口页。
 */
export function LoginScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const { profile, login } = useAccountProfile();
  const { toastVisible, toastMessage, showToast } = useTransientToast();
  const [agreed, setAgreed] = useState(false);
  const displayPhone = maskPhoneNumber(profile?.phone ?? '13700000202');

  const handleLogin = async () => {
    if (!agreed) {
      showToast('请先勾选协议');
      return;
    }

    await login(profile?.phone ?? '13700000202');
    router.replace('/mine');
  };

  return (
    <>
      <MinePageShell
        title=""
        onBack={() => router.back()}
        scrollable={false}
        backgroundColor="#FFFFFF"
        headerVariant="minimal">
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            paddingTop: scaleSize(78),
          }}>
          <Image
            source={MINE_LOGO_SOURCE}
            style={{
              width: scaleSize(88),
              height: scaleSize(88),
              borderRadius: scaleSize(24),
            }}
            resizeMode="contain"
          />

          <Text
            style={{
              marginTop: scaleSize(38),
              color: '#222222',
              fontSize: scaleSize(32),
              lineHeight: scaleSize(40),
              fontWeight: '700',
            }}>
            {displayPhone}
          </Text>

          <Text
            style={{
              marginTop: scaleSize(8),
              color: '#B1B1B1',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(20),
            }}>
            认证服务由中国移动提供
          </Text>

          <View
            style={{
              width: '100%',
              marginTop: scaleSize(38),
            }}>
            <MinePrimaryButton label="本机号码一键登录" onPress={handleLogin} />
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/mine-phone-login')}
            style={{ marginTop: scaleSize(20) }}>
            <Text
              style={{
                color: '#333333',
                fontSize: scaleSize(16),
                lineHeight: scaleSize(22),
                textDecorationLine: 'underline',
              }}>
              其他手机号登录
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => showToast('微信登录原型暂未接入')}
            style={{
              marginTop: scaleSize(78),
              width: scaleSize(52),
              height: scaleSize(52),
              borderRadius: scaleSize(26),
              borderWidth: 1,
              borderColor: '#EFEFEF',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <MineWechatIcon size={scaleSize(28)} />
          </Pressable>

          <View
            style={{
              marginTop: 'auto',
              marginBottom: scaleSize(24),
              width: '100%',
              flexDirection: 'row',
              alignItems: 'flex-start',
            }}>
            <MineCheckbox checked={agreed} onPress={() => setAgreed((current) => !current)} />

            <Text
              style={{
                marginLeft: scaleSize(10),
                flex: 1,
                color: '#9A9A9A',
                fontSize: scaleSize(12),
                lineHeight: scaleSize(18),
              }}>
              我同意并阅读
              <Text style={{ color: '#4A4A4A' }} onPress={() => router.push('/service-agreement')}>
                《用户协议》
              </Text>
              、
              <Text style={{ color: '#4A4A4A' }} onPress={() => router.push('/privacy-policy')}>
                《隐私保护政策》
              </Text>
              以及
              <Text style={{ color: '#4A4A4A' }} onPress={() => router.push('/service-agreement')}>
                《中国移动认证服务条款》
              </Text>
            </Text>
          </View>
        </View>
      </MinePageShell>

      <AppToast visible={toastVisible} message={toastMessage} />
    </>
  );
}
