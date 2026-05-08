import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BackHandler, Image, Pressable, Text, TextInput, View } from 'react-native';

import { MinePageShell, MinePrimaryButton, MINE_LOGO_SOURCE } from '@/components/mine';
import { normalizePhoneNumber, useAccountProfile } from '@/features/account';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

/**
 * 其他手机号登录页。
 */
export function PhoneLoginScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string | string[]; openId?: string | string[] }>();
  const { scaleSize } = useDesignScale();
  const { requestSmsCode } = useAccountProfile();
  const { showToast } = useTransientToast();
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const rawMode = Array.isArray(params.mode) ? params.mode[0] : params.mode;
  const rawOpenId = Array.isArray(params.openId) ? params.openId[0] : params.openId;
  const isWechatBindMode = rawMode === 'wechat-bind' && Boolean(rawOpenId?.trim());
  const normalizedPhone = normalizePhoneNumber(phone);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      router.replace('/mine-login');
      return true;
    });

    return () => {
      subscription.remove();
    };
  }, [router]);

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
      router.push({
        pathname: '/mine-login-code',
        params: {
          phone: normalizedPhone,
          ...(isWechatBindMode
            ? {
                mode: 'wechat-bind',
                openId: rawOpenId?.trim(),
              }
            : null),
        },
      });
    } catch (error) {
      showToast(error instanceof Error ? error.message : '验证码发送失败，请稍后再试');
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
            {isWechatBindMode ? '绑定手机号' : '手机号登录'}
          </Text>

          {isWechatBindMode ? (
            <Text
              style={{
                marginTop: scaleSize(8),
                color: '#8E8E93',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(20),
                textAlign: 'center',
              }}>
              微信登录前需要先完成手机号绑定
            </Text>
          ) : null}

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
              label={submitting ? '处理中...' : '下一步'}
              onPress={() => {
                void handleNext();
              }}
              disabled={normalizedPhone.length !== 11 || submitting}
            />
          </View>

          {!isWechatBindMode ? (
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
          ) : null}
        </View>
      </MinePageShell>
    </>
  );
}
