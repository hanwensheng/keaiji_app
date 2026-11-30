import { cancelAccountLogin } from '@/features/account/repository';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { BackHandler, Platform, Pressable, Text, View } from 'react-native';

import { MineCheckbox, MinePageShell, MineWechatIcon } from '@/components/mine';
import { LoginLoadingOverlay } from '@/components/mine/login-loading-overlay';
import { BrandLogo } from '@/components/ui/brand-logo';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import {
  CARRIER_AUTH_AGREEMENT_FALLBACK_LABEL,
  type CarrierAuthAgreement,
} from '@/features/account/carrier-auth-agreements';
import { returnAfterLogin } from '@/features/account/login-navigation';
import { setLatestLoginReturnTo } from '@/features/account/login-return-to';
import {
  getLatestCarrierAuthAgreement,
  OneTapLoginError,
  resolveCurrentCarrierAuthAgreement,
  warmUpOneTapLoginPage,
} from '@/features/account/one-tap-client';
import { maskPhoneNumber, useAccountProfile, WechatPhoneUnboundError } from '@/features/account';
import { requestWechatLoginCode } from '@/features/wechat';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

type LoginAction = 'one-tap' | 'phone-login' | 'wechat-login';
const WEB_DEBUG_LOGIN_PHONE = '13100000001';
const WEB_DEBUG_LOGIN_CODE = '111111';

function LoginAgreementSheet({
  visible,
  onClose,
  onAfterClose,
  onAccept,
  onOpenAgreement,
  onOpenPrivacy,
  onOpenCarrierAgreement,
  carrierAgreementLabel,
}: {
  visible: boolean;
  onClose: () => void;
  onAfterClose: () => void;
  onAccept: () => void;
  onOpenAgreement: () => void;
  onOpenPrivacy: () => void;
  onOpenCarrierAgreement: () => void;
  carrierAgreementLabel: string;
}) {
  const { scaleSize } = useDesignScale();
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(20),
  });
  const sheetHeight = scaleSize(264);

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      closeOnOverlayPress
      sheetStyle={{
        minHeight: sheetHeight,
        borderTopLeftRadius: scaleSize(24),
        borderTopRightRadius: scaleSize(24),
        paddingBottom: 0,
      }}>
      <View
        style={{
          minHeight: sheetHeight,
          paddingTop: scaleSize(40),
          paddingHorizontal: scaleSize(20),
          paddingBottom: bottomPadding,
        }}>
        <Text
          style={{
            marginHorizontal: scaleSize(20),
            color: '#222222',
            fontSize: scaleSize(20),
            fontStyle: 'normal',
            fontWeight: '500',
            textAlign: 'center',
            includeFontPadding: false,
          }}>
          服务协议及隐私保护
        </Text>

        <Text
          style={{
            marginTop: scaleSize(16),
            textAlign: 'center',
            color: '#999999',
            fontSize: scaleSize(16),
            fontStyle: 'normal',
            fontWeight: '400',
            includeFontPadding: false,
          }}>
          已阅读并同意{' '}
          <Text style={{ color: '#222222' }} onPress={onOpenAgreement}>
            《服务协议》
          </Text>
          、
          <Text style={{ color: '#222222' }} onPress={onOpenPrivacy}>
            《隐私政策》
          </Text>
          {' '}以及{' '}
          <Text style={{ color: '#222222' }} onPress={onOpenCarrierAgreement}>
            {carrierAgreementLabel}
          </Text>
        </Text>

        <View style={{ flex: 1 }} />

        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            gap: scaleSize(15),
          }}>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={{
              flex: 1,
              height: scaleSize(50),
              borderRadius: scaleSize(999),
              borderWidth: 1,
              borderColor: '#ABABAB',
              backgroundColor: '#FFFFFF',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                color: '#222222',
                fontSize: scaleSize(14),
                fontWeight: '400',
                includeFontPadding: false,
              }}>
              不同意
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={onAccept}
            style={{
              flex: 1,
              height: scaleSize(50),
              borderRadius: scaleSize(999),
              backgroundColor: '#222222',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                color: '#FFFFFF',
                fontSize: scaleSize(14),
                fontWeight: '500',
                includeFontPadding: false,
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
  const params = useLocalSearchParams<{ returnTo?: string | string[] }>();
  const { scaleSize } = useDesignScale();
  const { profile, loginByWechat, loginByOneTap, loginBySmsCode, requestSmsCode } = useAccountProfile();
  const { showToast } = useTransientToast();
  const [agreed, setAgreed] = useState(false);
  const [agreementSheetVisible, setAgreementSheetVisible] = useState(false);
  const [carrierAgreement, setCarrierAgreement] = useState<CarrierAuthAgreement | null>(() =>
    getLatestCarrierAuthAgreement()
  );
  const [wechatSubmitting, setWechatSubmitting] = useState(false);
  const [oneTapSubmitting, setOneTapSubmitting] = useState(false);
  const [webDebugSubmitting, setWebDebugSubmitting] = useState(false);
  const pendingActionRef = useRef<LoginAction | null>(null);
  const shouldContinueAfterCloseRef = useRef(false);
  const pendingLegalRouteRef = useRef<Href | null>(null);
  const restoredLoginRef = useRef(false);
  const oneTapPhoneLabel = profile?.phone ? maskPhoneNumber(profile.phone) : '本机号码';
  const bottomSafeSpacing = useBottomSafeSpacing({
    minimum: scaleSize(24),
    extra: scaleSize(16),
  });
  const rawReturnTo = Array.isArray(params.returnTo) ? params.returnTo[0] : params.returnTo;
  const returnTo = rawReturnTo?.trim();
  const phoneLoginParams = useMemo(() => (returnTo ? { returnTo } : {}), [returnTo]);
  const showWebDebugQuickLogin = Platform.OS === 'web' && __DEV__;
  const carrierAgreementLabel = carrierAgreement?.label ?? CARRIER_AUTH_AGREEMENT_FALLBACK_LABEL;
  const carrierAgreementRoute = useMemo<Href>(() => {
    if (!carrierAgreement) {
      return '/carrier-auth-agreements';
    }

    return {
      pathname: '/legal-webview',
      params: {
        title: carrierAgreement.title,
        url: carrierAgreement.url,
      },
    };
  }, [carrierAgreement]);

  const openCarrierAgreementLink = useCallback(async () => {
    if (carrierAgreement) {
      router.push(carrierAgreementRoute);
      return;
    }

    const resolvedAgreement = await resolveCurrentCarrierAuthAgreement();

    if (resolvedAgreement) {
      setCarrierAgreement(resolvedAgreement);
      router.push({
        pathname: '/legal-webview',
        params: {
          title: resolvedAgreement.title,
          url: resolvedAgreement.url,
        },
      });
      return;
    }

    router.push('/carrier-auth-agreements');
  }, [carrierAgreement, carrierAgreementRoute, router]);

  const replaceAfterLogin = useCallback(() => {
    setLatestLoginReturnTo(returnTo);
    returnAfterLogin(router, returnTo);
  }, [returnTo, router]);

  // 登录成功后历史栈仍可能回到此页；此时直接恢复原业务页，不能再次要求用户登录。
  useEffect(() => {
    if (!profile?.isLoggedIn || restoredLoginRef.current) {
      return;
    }

    restoredLoginRef.current = true;
    replaceAfterLogin();
  }, [profile?.isLoggedIn, replaceAfterLogin]);

  const handleBack = useCallback(async () => {
    await cancelAccountLogin();
    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace('/home');
  }, [router]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    let active = true;
    void warmUpOneTapLoginPage();
    void resolveCurrentCarrierAuthAgreement().then((agreement) => {
      if (active && agreement) {
        setCarrierAgreement(agreement);
      }
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const executeLoginAction = useCallback(
    async (action: LoginAction) => {
      if (action === 'phone-login') {
        router.replace({
          pathname: '/mine-phone-login',
          params: phoneLoginParams,
        });
        return;
      }
      if (action === 'one-tap') {
        if (oneTapSubmitting) {
          return;
        }

        try {
          setOneTapSubmitting(true);
          await loginByOneTap();
          replaceAfterLogin();
        } catch (error) {
          if (error instanceof OneTapLoginError) {
            if (error.code === 'cancelled') {
              showToast('已取消本机号码一键登录');
              return;
            }

            if (error.code === 'unsupported') {
              showToast('当前网络环境暂不支持本机号码一键登录，请使用短信验证码登录');
              router.replace({
                pathname: '/mine-phone-login',
                params: phoneLoginParams,
              });
              return;
            }

            if (error.code === 'timeout') {
              showToast('运营商认证服务响应超时，请使用短信验证码登录');
              router.replace({
                pathname: '/mine-phone-login',
                params: phoneLoginParams,
              });
              return;
            }

            if (error.code === 'failed') {
              showToast(error.message || '运营商认证服务暂不可用，请使用短信验证码登录');
              router.replace({
                pathname: '/mine-phone-login',
                params: phoneLoginParams,
              });
              return;
            }
          }

          showToast(error instanceof Error ? error.message : '运营商认证服务暂不可用，请使用短信验证码登录');
        } finally {
          setOneTapSubmitting(false);
        }

        return;
      }

      if (wechatSubmitting) {
        return;
      }

      try {
        setWechatSubmitting(true);
        const authPayload = await requestWechatLoginCode();
        // iOS 从微信返回时立即请求可能遇到连接中断，留出恢复时间。
        if (Platform.OS === 'ios') {
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
        await loginByWechat(authPayload.code);
        replaceAfterLogin();
      } catch (error) {
        if (error instanceof WechatPhoneUnboundError) {
          showToast(error.message || '请先绑定手机号');
          router.replace({
            pathname: '/mine-phone-login',
            params: {
              mode: 'wechat-bind',
              openId: error.openId,
              ...(returnTo ? { returnTo } : null),
            },
          });
          return;
        }

        showToast(error instanceof Error ? error.message : '微信登录失败，请稍后重试');
      } finally {
        setWechatSubmitting(false);
      }
    },
    [loginByOneTap, loginByWechat, oneTapSubmitting, phoneLoginParams, replaceAfterLogin, returnTo, router, showToast, wechatSubmitting]
  );

  const requestLoginAction = useCallback(
    (action: LoginAction) => {
      if (action === 'one-tap') {
        if (!agreed) {
          showToast('请同意服务协议');
        } else {
          void executeLoginAction(action);
        }
        return;
      }

      if (agreed) {
        void executeLoginAction(action);
        return;
      }

      pendingActionRef.current = action;
      shouldContinueAfterCloseRef.current = false;
      setAgreementSheetVisible(true);
    },
    [agreed, executeLoginAction, showToast]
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
    if (pendingLegalRouteRef.current) {
      const nextRoute = pendingLegalRouteRef.current;
      pendingLegalRouteRef.current = null;
      pendingActionRef.current = null;
      shouldContinueAfterCloseRef.current = false;
      router.push(nextRoute);
      return;
    }

    const nextAction = shouldContinueAfterCloseRef.current ? pendingActionRef.current : null;
    pendingActionRef.current = null;
    shouldContinueAfterCloseRef.current = false;

    if (!nextAction) {
      return;
    }

    void executeLoginAction(nextAction);
  };

  const handleOpenLegalFromSheet = useCallback(
    (route: Href) => {
      pendingLegalRouteRef.current = route;
      shouldContinueAfterCloseRef.current = false;
      setAgreementSheetVisible(false);
    },
    []
  );

  const handleWebDebugQuickLogin = useCallback(async () => {
    if (!showWebDebugQuickLogin || oneTapSubmitting || wechatSubmitting || webDebugSubmitting) {
      return;
    }

    try {
      setWebDebugSubmitting(true);
      await requestSmsCode(WEB_DEBUG_LOGIN_PHONE);
      await loginBySmsCode(WEB_DEBUG_LOGIN_PHONE, WEB_DEBUG_LOGIN_CODE);
      replaceAfterLogin();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Web 调试快捷登录失败，请稍后重试');
    } finally {
      setWebDebugSubmitting(false);
    }
  }, [
    loginBySmsCode,
    oneTapSubmitting,
    replaceAfterLogin,
    requestSmsCode,
    showToast,
    showWebDebugQuickLogin,
    webDebugSubmitting,
    wechatSubmitting,
  ]);

  return (
    <View style={{ flex: 1 }}>
      <MinePageShell
        title=""
        onBack={handleBack}
        scrollable={false}
        backgroundColor="#FFFFFF"
        headerVariant="minimal"
        bodyPaddingHorizontal={28}>
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            paddingTop: scaleSize(150),
          }}>
          <BrandLogo size={scaleSize(80)} />

          <Text
            style={{
              marginTop: scaleSize(44),
              color: '#222222',
              fontSize: scaleSize(30),
              fontWeight: '700',
            }}>
            {oneTapPhoneLabel}
          </Text>

          <Text
            style={{
              marginTop: scaleSize(3),
              color: '#9B9B9B',
              fontSize: scaleSize(12),
            }}>
            认证服务由运营商提供
          </Text>

          <View
            style={{
              width: '100%',
              marginTop: scaleSize(37),
            }}>
            <Pressable
              accessibilityRole="button"
              onPress={() => requestLoginAction('one-tap')}
              disabled={oneTapSubmitting || wechatSubmitting}
              style={{
                height: scaleSize(50),
                borderRadius: 999,
                backgroundColor: oneTapSubmitting || wechatSubmitting ? '#8F8F8F' : '#222222',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text
                style={{
                  color: '#FFFFFF',
                  fontSize: scaleSize(16),
                  fontWeight: '600',
                }}>
                {oneTapSubmitting ? '正在拉起认证服务...' : '本机号码一键登录'}
              </Text>
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={oneTapSubmitting || wechatSubmitting || webDebugSubmitting}
            onPress={() => requestLoginAction('phone-login')}
            style={{
              marginTop: scaleSize(20),
              opacity: oneTapSubmitting || wechatSubmitting || webDebugSubmitting ? 0.6 : 1,
            }}>
            <Text
              style={{
                color: '#666666',
                fontSize: scaleSize(14),
              }}>
              其他手机号登录
            </Text>
          </Pressable>

          {showWebDebugQuickLogin ? (
            <View
              style={{
                width: '100%',
                marginTop: scaleSize(18),
                paddingHorizontal: scaleSize(16),
                paddingVertical: scaleSize(14),
                borderRadius: scaleSize(16),
                backgroundColor: '#F6F6F6',
              }}>
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(13),
                  fontWeight: '600',
                }}>
                Web 调试快捷登录
              </Text>
              <Text
                style={{
                  marginTop: scaleSize(6),
                  color: '#7A7A7A',
                  fontSize: scaleSize(12),
                }}>
                手机号 {WEB_DEBUG_LOGIN_PHONE}，验证码 {WEB_DEBUG_LOGIN_CODE}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  void handleWebDebugQuickLogin();
                }}
                disabled={oneTapSubmitting || wechatSubmitting || webDebugSubmitting}
                style={{
                  marginTop: scaleSize(12),
                  height: scaleSize(42),
                  borderRadius: scaleSize(999),
                  backgroundColor: oneTapSubmitting || wechatSubmitting || webDebugSubmitting ? '#B9B9B9' : '#222222',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Text
                  style={{
                    color: '#FFFFFF',
                    fontSize: scaleSize(14),
                    fontWeight: '600',
                  }}>
                  {webDebugSubmitting ? '快捷登录中...' : '使用测试账号快捷登录'}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {/* <View
            style={{
              marginTop: scaleSize(70),
              alignItems: 'center',
            }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={wechatSubmitting ? '微信登录中' : '微信登录'}
              accessibilityState={{ disabled: wechatSubmitting || oneTapSubmitting, busy: wechatSubmitting }}
              disabled={wechatSubmitting || oneTapSubmitting}
              onPress={() => requestLoginAction('wechat-login')}
              style={{
                width: scaleSize(52),
                height: scaleSize(52),
                borderRadius: scaleSize(26),
                borderWidth: 1,
                borderColor: '#EFEFEF',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: wechatSubmitting || oneTapSubmitting ? 0.6 : 1,
              }}>
              <MineWechatIcon size={scaleSize(32)} />
            </Pressable>

            <Text
              style={{
                marginTop: scaleSize(10),
                color: '#777777',
                fontSize: scaleSize(13),
              }}>
              {wechatSubmitting ? '微信登录中...' : '微信登录'}
            </Text>
          </View> */}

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
              }}>
              我已阅读并同意
              <Text style={{ color: '#4A4A4A' }} onPress={() => router.push('/service-agreement')}>
                《用户协议》
              </Text>
              、
              <Text style={{ color: '#4A4A4A' }} onPress={() => router.push('/privacy-policy')}>
                《隐私保护政策》
              </Text>
              以及
              <Text
                style={{ color: '#4A4A4A' }}
                onPress={() => {
                  void openCarrierAgreementLink();
                }}>
                {carrierAgreementLabel}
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
        onOpenAgreement={() => handleOpenLegalFromSheet('/service-agreement')}
        onOpenPrivacy={() => handleOpenLegalFromSheet('/privacy-policy')}
        onOpenCarrierAgreement={() => handleOpenLegalFromSheet(carrierAgreementRoute)}
        carrierAgreementLabel={carrierAgreementLabel}
      />
      <LoginLoadingOverlay visible={wechatSubmitting || webDebugSubmitting} />
    </View>
  );
}
