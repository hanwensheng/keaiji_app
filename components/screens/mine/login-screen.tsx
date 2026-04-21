import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { Image, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MineCheckbox, MinePageShell, MinePrimaryButton, MINE_LOGO_SOURCE, MineWechatIcon } from '@/components/mine';
import { AppToast } from '@/components/ui/app-toast';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { maskPhoneNumber, useAccountProfile } from '@/features/account';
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
  const insets = useSafeAreaInsets();

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      sheetStyle={{ minHeight: scaleSize(264) }}>
      <View
        style={{
          minHeight: scaleSize(264),
          paddingTop: scaleSize(30),
          paddingHorizontal: scaleSize(20),
          paddingBottom: insets.bottom + scaleSize(24),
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
            marginTop: scaleSize(28),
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
  const { profile, login } = useAccountProfile();
  const { toastVisible, toastMessage, showToast } = useTransientToast();
  const [agreed, setAgreed] = useState(false);
  const [agreementSheetVisible, setAgreementSheetVisible] = useState(false);
  const pendingActionRef = useRef<LoginAction | null>(null);
  const shouldContinueAfterCloseRef = useRef(false);
  const displayPhone = maskPhoneNumber(profile?.phone ?? '13700000202');

  const executeLoginAction = useCallback(
    async (action: LoginAction) => {
      if (action === 'one-tap') {
        await login(profile?.phone ?? '13700000202');
        router.replace('/mine');
        return;
      }

      if (action === 'phone-login') {
        router.push('/mine-phone-login');
        return;
      }

      showToast('微信登录原型暂未接入');
    },
    [login, profile?.phone, router, showToast]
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
            <MinePrimaryButton label="本机号码一键登录" onPress={() => requestLoginAction('one-tap')} />
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => requestLoginAction('phone-login')}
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

      <LoginAgreementSheet
        visible={agreementSheetVisible}
        onClose={handleCloseAgreementSheet}
        onAfterClose={handleAgreementAfterClose}
        onAccept={handleAcceptAgreement}
        onOpenAgreement={() => router.push('/service-agreement')}
        onOpenPrivacy={() => router.push('/privacy-policy')}
        onOpenCertification={() => router.push('/service-agreement')}
      />
      <AppToast visible={toastVisible} message={toastMessage} />
    </>
  );
}
