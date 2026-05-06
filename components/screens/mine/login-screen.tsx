import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { Image, Pressable, Text, View } from 'react-native';

import { MineCheckbox, MinePageShell, MinePrimaryButton, MINE_LOGO_SOURCE, MineWechatIcon } from '@/components/mine';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { useAccountProfile, WechatPhoneUnboundError } from '@/features/account';
import { requestWechatLoginCode } from '@/features/wechat';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

type LoginAction = 'one-tap' | 'phone-login' | 'wechat-login';

function LoginAgreementSheet({
  visible,
  onClose,
  onAfterClose,
  onAccept,
  onOpenAgreement,
  onOpenPrivacy,
  onOpenCertification,
}: {
  visible: boolean;
  onClose: () => void;
  onAfterClose: () => void;
  onAccept: () => void;
  onOpenAgreement: () => void;
  onOpenPrivacy: () => void;
  onOpenCertification: () => void;
}) {
  const { scaleSize } = useDesignScale();
  const bottomPadding = scaleSize(16);

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      sheetStyle={{ minHeight: scaleSize(236) }}>
      <View
        style={{
          minHeight: scaleSize(236),
          paddingTop: scaleSize(24),
          paddingHorizontal: scaleSize(20),
          paddingBottom: bottomPadding,
        }}>
        <Text
          style={{
            textAlign: 'center',
            color: '#222222',
            fontSize: scaleSize(18),
            lineHeight: scaleSize(25),
            fontWeight: '700',
          }}>
          服务协议及隐私保护
        </Text>

        <Text
          style={{
            marginTop: scaleSize(16),
            textAlign: 'center',
            color: '#8E8E93',
            fontSize: scaleSize(14),
            lineHeight: scaleSize(24),
          }}>
          已阅读并同意
          <Text style={{ color: '#4A4A4A' }} onPress={onOpenAgreement}>
            《服务协议》
          </Text>
          、
          <Text style={{ color: '#4A4A4A' }} onPress={onOpenPrivacy}>
            《隐私政策》
          </Text>
          以及{'\n'}
          <Text style={{ color: '#4A4A4A' }} onPress={onOpenCertification}>
            《中国移动认证服务条款》
          </Text>
        </Text>

        <View
          style={{
            marginTop: scaleSize(22),
            flexDirection: 'row',
            justifyContent: 'space-between',
            gap: scaleSize(14),
          }}>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={{
              flex: 1,
              height: scaleSize(48),
              borderRadius: scaleSize(999),
              borderWidth: 1,
              borderColor: '#CFCFCF',
              backgroundColor: '#FFFFFF',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                color: '#444444',
                fontSize: scaleSize(16),
                lineHeight: scaleSize(22),
                fontWeight: '500',
              }}>
              不同意
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={onAccept}
            style={{
              flex: 1,
              height: scaleSize(48),
              borderRadius: scaleSize(999),
              backgroundColor: '#222222',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                color: '#FFFFFF',
                fontSize: scaleSize(16),
                lineHeight: scaleSize(22),
                fontWeight: '600',
              }}>
              同意
            </Text>
          </Pressable>
        </View>
      </View>
    </BottomSheetModal>
  );
}

/**
 * 登录入口页。
 */
export function LoginScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const { loginByWechat } = useAccountProfile();
  const { showToast } = useTransientToast();
  const [agreed, setAgreed] = useState(false);
  const [agreementSheetVisible, setAgreementSheetVisible] = useState(false);
  const [wechatSubmitting, setWechatSubmitting] = useState(false);
  const pendingActionRef = useRef<LoginAction | null>(null);
  const shouldContinueAfterCloseRef = useRef(false);
  const bottomSafeSpacing = useBottomSafeSpacing({
    minimum: scaleSize(24),
    extra: scaleSize(16),
  });

  const executeLoginAction = useCallback(
    async (action: LoginAction) => {
      if (action === 'one-tap' || action === 'phone-login') {
        router.push('/mine-phone-login');
        return;
      }

      if (wechatSubmitting) {
        return;
      }

      try {
        setWechatSubmitting(true);
        const authPayload = await requestWechatLoginCode();
        await loginByWechat(authPayload.code);
        router.replace('/mine');
      } catch (error) {
        if (error instanceof WechatPhoneUnboundError) {
          showToast(error.message || '请先绑定手机号');
          router.push({
            pathname: '/mine-phone-login',
            params: {
              mode: 'wechat-bind',
              openId: error.openId,
            },
          });
          return;
        }

        showToast(error instanceof Error ? error.message : '微信登录失败，请稍后重试');
      } finally {
        setWechatSubmitting(false);
      }
    },
    [loginByWechat, router, showToast, wechatSubmitting]
  );

  const requestLoginAction = useCallback(
    (action: LoginAction) => {
      if (agreed) {
        void executeLoginAction(action);
        return;
      }

      pendingActionRef.current = action;
      shouldContinueAfterCloseRef.current = false;
      setAgreementSheetVisible(true);
    },
    [agreed, executeLoginAction]
  );

  const handleCloseAgreementSheet = () => {
    pendingActionRef.current = null;
    shouldContinueAfterCloseRef.current = false;
    setAgreementSheetVisible(false);
  };

  const handleAcceptAgreement = () => {
    setAgreed(true);
    shouldContinueAfterCloseRef.current = true;
    setAgreementSheetVisible(false);
  };

  const handleAgreementAfterClose = () => {
    const nextAction = shouldContinueAfterCloseRef.current ? pendingActionRef.current : null;
    pendingActionRef.current = null;
    shouldContinueAfterCloseRef.current = false;

    if (!nextAction) {
      return;
    }

    void executeLoginAction(nextAction);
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
              fontSize: scaleSize(28),
              lineHeight: scaleSize(36),
              fontWeight: '700',
            }}>
            欢迎登录壳爱记
          </Text>

          <Text
            style={{
              marginTop: scaleSize(8),
              color: '#B1B1B1',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(20),
            }}>
            支持手机号验证码登录与微信授权登录
          </Text>

          <View
            style={{
              width: '100%',
              marginTop: scaleSize(38),
            }}>
            <MinePrimaryButton label="手机号验证码登录" onPress={() => requestLoginAction('phone-login')} />
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => requestLoginAction('one-tap')}
            style={{ marginTop: scaleSize(20) }}>
            <Text
              style={{
                color: '#333333',
                fontSize: scaleSize(16),
                lineHeight: scaleSize(22),
                textDecorationLine: 'underline',
              }}>
              使用手机号验证码继续
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={wechatSubmitting}
            onPress={() => requestLoginAction('wechat-login')}
            style={{
              marginTop: scaleSize(78),
              width: scaleSize(52),
              height: scaleSize(52),
              borderRadius: scaleSize(26),
              borderWidth: 1,
              borderColor: '#EFEFEF',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: wechatSubmitting ? 0.6 : 1,
            }}>
            <MineWechatIcon size={scaleSize(28)} />
          </Pressable>

          <View
            style={{
              marginTop: 'auto',
              marginBottom: bottomSafeSpacing,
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

      <LoginAgreementSheet
        visible={agreementSheetVisible}
        onClose={handleCloseAgreementSheet}
        onAfterClose={handleAgreementAfterClose}
        onAccept={handleAcceptAgreement}
        onOpenAgreement={() => router.push('/service-agreement')}
        onOpenPrivacy={() => router.push('/privacy-policy')}
        onOpenCertification={() => router.push('/service-agreement')}
      />
    </>
  );
}
