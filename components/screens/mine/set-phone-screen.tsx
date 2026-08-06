import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { MinePageShell, MinePrimaryButton } from '@/components/mine';
import { AlignedTextInput } from '@/components/ui/aligned-text-input';
import { normalizePhoneNumber, useAccountProfile } from '@/features/account';
import { callServicePhone, DEFAULT_SERVICE_PHONE, loadGeneralSetting } from '@/features/general-setting';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

const SMS_CODE_LENGTH = 6;

/**
 * 更换手机号第二步：填写新手机号。
 */
export function SetPhoneScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const { changePhoneNumber, loading, requestSmsCode } = useAccountProfile();
  const { showToast } = useTransientToast();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [servicePhone, setServicePhone] = useState(DEFAULT_SERVICE_PHONE);
  const normalizedPhone = normalizePhoneNumber(phone);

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
    if (countdown > 0 || loading || submitting) {
      return;
    }

    if (normalizedPhone.length !== 11) {
      showToast('请输入正确的新手机号');
      return;
    }

    try {
      await requestSmsCode(normalizedPhone, { requireAuth: true });
      setCountdown(56);
      showToast('验证码已发送');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '验证码发送失败，请稍后再试');
    }
  };

  const handleSubmit = async () => {
    if (submitting) {
      return;
    }

    if (normalizedPhone.length !== 11) {
      showToast('请输入正确的新手机号');
      return;
    }

    if (code.length < SMS_CODE_LENGTH) {
      showToast('请输入验证码');
      return;
    }

    try {
      setSubmitting(true);
      await changePhoneNumber(normalizedPhone, code);
      showToast('手机号设置成功');
      router.replace('/mine-account-security');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '手机号设置失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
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
        footerBottomMinimum={30}
        footer={
          <MinePrimaryButton
            label={submitting ? '提交中...' : '提交'}
            onPress={() => void handleSubmit()}
            disabled={
              submitting || normalizedPhone.length !== 11 || code.length < SMS_CODE_LENGTH
            }
          />
        }>
        <View style={{ paddingTop: scaleSize(26) }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(14),
              fontWeight: '600',
            }}>
            设置新手机号
          </Text>

          <View
            style={{
              marginTop: scaleSize(22),
              borderRadius: scaleSize(8),
              backgroundColor: '#FFFFFF',
              paddingHorizontal: scaleSize(18),
            }}>
            <AlignedTextInput
              keyboardType="number-pad"
              maxLength={11}
              onChangeText={setPhone}
              placeholder="请输入新手机号"
              placeholderTextColor="#BCBCBC"
              style={{
                height: scaleSize(56),
                color: '#222222',
                fontSize: scaleSize(13),
              }}
              value={phone}
            />
          </View>

          <View
            style={{
              marginTop: scaleSize(14),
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

            <Pressable
              disabled={countdown > 0 || loading || submitting}
              onPress={() => void handleSendCode()}>
              <Text
                style={{
                  color: countdown > 0 || loading || submitting ? '#B6B6B6' : '#222222',
                  fontSize: scaleSize(13),
                  fontWeight: '500',
                }}>
                {countdown > 0
                  ? `获取验证码（${countdown}s）`
                  : loading
                    ? '发送中...'
                    : '获取验证码'}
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
