import { useCallback, useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BackHandler, Pressable, Text, View } from 'react-native';

import { MinePageShell, MinePrimaryButton } from '@/components/mine';
import { AlignedTextInput } from '@/components/ui/aligned-text-input';
import { normalizePhoneNumber, useAccountProfile } from '@/features/account';
import { setLatestLoginReturnTo } from '@/features/account/login-return-to';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

/**
 * 其他手机号登录页。
 */
export function PhoneLoginScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    mode?: string | string[];
    openId?: string | string[];
    returnTo?: string | string[];
  }>();
  const { scaleSize } = useDesignScale();
  const { requestSmsCode } = useAccountProfile();
  const { showToast } = useTransientToast();
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const rawMode = Array.isArray(params.mode) ? params.mode[0] : params.mode;
  const rawOpenId = Array.isArray(params.openId) ? params.openId[0] : params.openId;
  const rawReturnTo = Array.isArray(params.returnTo) ? params.returnTo[0] : params.returnTo;
  const returnTo = rawReturnTo?.trim();
  const isWechatBindMode = rawMode === 'wechat-bind' && Boolean(rawOpenId?.trim());
  const normalizedPhone = normalizePhoneNumber(phone);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);

    return () => {
      subscription.remove();
    };
  }, []);

  const handleBackToLogin = useCallback(() => {
    setLatestLoginReturnTo(returnTo);
    router.replace({
      pathname: '/mine-login',
      params: returnTo ? { returnTo } : {},
    });
  }, [returnTo, router]);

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
      setLatestLoginReturnTo(returnTo);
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
          ...(returnTo ? { returnTo } : null),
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
      <MinePageShell
        title=""
        onBack={handleBackToLogin}
        scrollable={false}
        backgroundColor="#FFFFFF"
        bodyPaddingHorizontal={28}>
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            paddingTop: scaleSize(58),
          }}>
          <Text
            style={{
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
              marginTop: scaleSize(isWechatBindMode ? 55 : 120),
              height: scaleSize(56),
              borderRadius: scaleSize(28),
              backgroundColor: '#F7F7F7',
              paddingHorizontal: scaleSize(20),
              flexDirection: 'row',
              alignItems: 'center',
            }}>
            <Text
              style={{
                color: '#222222',
                fontSize: scaleSize(16),
                lineHeight: scaleSize(22),
                fontWeight: '500',
              }}>
              +86
            </Text>
            <View
              style={{
                width: 1,
                height: scaleSize(18),
                marginLeft: scaleSize(12),
                backgroundColor: '#E2E2E2',
              }}
            />
            <AlignedTextInput
              keyboardType="number-pad"
              maxLength={11}
              onChangeText={setPhone}
              placeholder="请输入手机号"
              placeholderTextColor="#B8B8B8"
              style={{
                flex: 1,
                height: scaleSize(56),
                marginLeft: scaleSize(18),
                color: '#222222',
                fontSize: scaleSize(14),
              }}
              lineHeight={20}
              value={phone}
            />
          </View>

          <View
            style={{
              width: '100%',
              marginTop: scaleSize(isWechatBindMode ? 34 : 82),
            }}>
            <MinePrimaryButton
              label={submitting ? '处理中...' : isWechatBindMode ? '发送验证码' : '登录'}
              onPress={() => {
                void handleNext();
              }}
              disabled={normalizedPhone.length !== 11 || submitting}
              style={{ height: scaleSize(50) }}
            />
          </View>

          {!isWechatBindMode ? (
            <Pressable
              accessibilityRole="button"
              onPress={handleBackToLogin}
              style={{
                marginTop: scaleSize(18),
              }}>
              <Text
                style={{
                  color: '#666666',
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(18),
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
