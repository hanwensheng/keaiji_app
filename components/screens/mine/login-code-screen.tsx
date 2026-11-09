import { useCallback, useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BackHandler, Pressable, Text, View } from 'react-native';

import { MinePageShell } from '@/components/mine';
import { LoginLoadingOverlay } from '@/components/mine/login-loading-overlay';
import { maskPhoneNumber, normalizePhoneNumber, useAccountProfile } from '@/features/account';
import { returnAfterLogin } from '@/features/account/login-navigation';
import { setLatestLoginReturnTo } from '@/features/account/login-return-to';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useSafeRouterBack } from '@/hooks/use-safe-router-back';

const KEYPAD_ROWS = [
  [
    { key: '1', label: '1' },
    { key: '2', label: '2', subLabel: 'ABC' },
    { key: '3', label: '3', subLabel: 'DEF' },
  ],
  [
    { key: '4', label: '4', subLabel: 'GHI' },
    { key: '5', label: '5', subLabel: 'JKL' },
    { key: '6', label: '6', subLabel: 'MNO' },
  ],
  [
    { key: '7', label: '7', subLabel: 'PQRS' },
    { key: '8', label: '8', subLabel: 'TUV' },
    { key: '9', label: '9', subLabel: 'WXYZ' },
  ],
  [
    { key: 'placeholder-left', label: '' },
    { key: '0', label: '0' },
    { key: 'delete', label: '⌫' },
  ],
];
const SMS_CODE_LENGTH = 6;
const SMS_RESEND_COOLDOWN_SECONDS = 60;
const SMS_RESEND_COOLDOWN_MS = SMS_RESEND_COOLDOWN_SECONDS * 1000;

/**
 * 登录验证码页。
 */
export function LoginCodeScreen() {
  const router = useRouter();
  const safeBack = useSafeRouterBack('/mine-login');
  const params = useLocalSearchParams<{
    mode?: string | string[];
    openId?: string | string[];
    phone?: string | string[];
    returnTo?: string | string[];
    sentAt?: string | string[];
  }>();
  const { scaleSize } = useDesignScale();
  const { bindWechatPhone, loading, loginBySmsCode, requestSmsCode } = useAccountProfile();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resendCountdown, setResendCountdown] = useState(0);
  const rawPhone = Array.isArray(params.phone) ? params.phone[0] : params.phone;
  const rawMode = Array.isArray(params.mode) ? params.mode[0] : params.mode;
  const rawOpenId = Array.isArray(params.openId) ? params.openId[0] : params.openId;
  const rawReturnTo = Array.isArray(params.returnTo) ? params.returnTo[0] : params.returnTo;
  const rawSentAt = Array.isArray(params.sentAt) ? params.sentAt[0] : params.sentAt;
  const phone = normalizePhoneNumber(rawPhone ?? '');
  const openId = rawOpenId?.trim() ?? '';
  const returnTo = rawReturnTo?.trim();
  const sentAt = Number(rawSentAt ?? 0);
  const [resendAvailableAt, setResendAvailableAt] = useState(() =>
    (Number.isFinite(sentAt) && sentAt > 0 ? sentAt : Date.now()) + SMS_RESEND_COOLDOWN_MS
  );
  const isWechatBindMode = rawMode === 'wechat-bind' && Boolean(openId);
  const keypadBottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(18),
    extra: scaleSize(8),
  });

  const replaceAfterLogin = useCallback(() => {
    setLatestLoginReturnTo(returnTo);
    returnAfterLogin(router, returnTo);
  }, [returnTo, router]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);

    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    const updateCountdown = () => {
      const remainingMs = resendAvailableAt - Date.now();
      setResendCountdown(Math.max(0, Math.ceil(remainingMs / 1000)));
    };

    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [resendAvailableAt]);

  const handleKeyPress = (key: string) => {
    if (loading) {
      return;
    }

    if (key === 'placeholder-left') {
      return;
    }

    if (key === 'delete') {
      setError('');
      setCode((current) => current.slice(0, -1));
      return;
    }

    if (code.length >= SMS_CODE_LENGTH) {
      return;
    }

    const nextCode = `${code}${key}`;
    setError('');
    setCode(nextCode);

    if (nextCode.length !== SMS_CODE_LENGTH) {
      return;
    }

    if (phone.length !== 11) {
      setError('手机号参数异常，请返回重新输入');
      setCode('');
      return;
    }

    setSubmitting(true);
    const submitTask = isWechatBindMode ? bindWechatPhone(openId, phone, nextCode) : loginBySmsCode(phone, nextCode);

    void submitTask
      .then(() => {
        replaceAfterLogin();
      })
      .catch((nextError) => {
        setError(nextError instanceof Error ? nextError.message : '验证码错误，请重新输入');
        setCode('');
      })
      .finally(() => setSubmitting(false));
  };

  const handleResend = async () => {
    if (loading || resendCountdown > 0 || phone.length !== 11) {
      return;
    }

    try {
      await requestSmsCode(phone);
      setCode('');
      setError('');
      setResendAvailableAt(Date.now() + SMS_RESEND_COOLDOWN_MS);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : '验证码发送失败，请稍后再试');
    }
  };

  return (
    <View style={{ flex: 1 }}>
    <MinePageShell
      title=""
      onBack={safeBack}
      scrollable={false}
      backgroundColor="#FFFFFF"
      headerVariant="minimal"
      bodyPaddingTop={0}>
      <View style={{ flex: 1, paddingTop: scaleSize(82) }}>
        <Text
          style={{
            color: '#222222',
            fontSize: scaleSize(28),
            fontWeight: '700',
            textAlign: 'center',
          }}>
          {isWechatBindMode ? '绑定手机号' : '请输入验证码'}
        </Text>

        {phone ? (
          <View
            style={{
              marginTop: scaleSize(8),
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: scaleSize(2),
            }}>
            <Text
              style={{
                color: '#8E8E93',
                fontSize: scaleSize(14),
              }}>
              已发送至 {maskPhoneNumber(phone)}
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={loading || resendCountdown > 0}
              onPress={() => void handleResend()}
              style={{
                width: scaleSize(108),
                alignItems: 'center',
              }}>
              <Text
                style={{
                  color: loading || resendCountdown > 0 ? '#8E8E93' : '#222222',
                  fontSize: scaleSize(13),
                  textAlign: 'left',
                  textDecorationLine: resendCountdown > 0 ? 'underline' : 'none',
                }}>
                {resendCountdown > 0 ? `重新发送（${resendCountdown}s）` : '重新发送'}
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View
          style={{
            marginTop: scaleSize(phone ? 88 : 110),
            flexDirection: 'row',
            justifyContent: 'space-between',
          }}>
          {new Array(SMS_CODE_LENGTH).fill(null).map((_, index) => {
            const value = code[index];

            return (
              <View
                key={index}
                style={{
                  width: scaleSize(48),
                  height: scaleSize(58),
                  borderRadius: scaleSize(10),
                  backgroundColor: '#F5F5F5',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Text
                  style={{
                    color: '#222222',
                    fontSize: scaleSize(28),
                    fontWeight: '700',
                  }}>
                  {value ?? ''}
                </Text>
              </View>
            );
          })}
        </View>

        <Text
          style={{
            minHeight: scaleSize(22),
            marginTop: scaleSize(18),
            color: error ? '#E5484D' : loading ? '#8E8E93' : 'transparent',
            fontSize: scaleSize(13),
            textAlign: 'center',
          }}>
          {error || (loading ? '验证中...' : ' ')}
        </Text>

        <View
          style={{
            marginTop: 'auto',
            marginLeft: scaleSize(-20),
            marginRight: scaleSize(-20),
            backgroundColor: '#D8DBE2',
            paddingHorizontal: scaleSize(6),
            paddingTop: scaleSize(10),
            paddingBottom: keypadBottomPadding,
          }}>
          {KEYPAD_ROWS.map((row, rowIndex) => (
            <View
              key={rowIndex}
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: rowIndex === KEYPAD_ROWS.length - 1 ? 0 : scaleSize(6),
              }}>
              {row.map((item) => {
                const disabled = item.key === 'placeholder-left';

                return (
                  <Pressable
                    key={item.key}
                    disabled={disabled}
                    onPress={() => handleKeyPress(item.key)}
                    style={{
                      width: scaleSize(111),
                      height: scaleSize(40),
                      borderRadius: scaleSize(6),
                      backgroundColor: disabled ? 'transparent' : '#FFFFFF',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <Text
                      style={{
                        color: '#222222',
                        fontSize: item.key === 'delete' ? scaleSize(18) : scaleSize(24),
                        fontWeight: item.key === 'delete' ? '500' : '400',
                      }}>
                      {item.label}
                    </Text>

                    {item.subLabel ? (
                      <Text
                        style={{
                          marginTop: scaleSize(-2),
                          color: '#5F5F5F',
                          fontSize: scaleSize(8),
                          fontWeight: '500',
                        }}>
                        {item.subLabel}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      </View>
    </MinePageShell>
    <LoginLoadingOverlay visible={submitting} />
    </View>
  );
}
