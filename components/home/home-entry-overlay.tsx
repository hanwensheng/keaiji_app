import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Platform, View } from 'react-native';

import { DeviceNotDetectedSheet } from '@/components/home/device-not-detected-sheet';
import { HomeStartPanel } from '@/components/home/home-start-panel';
import { UnsupportedDeviceSheet } from '@/components/home/unsupported-device-sheet';
import { PrivacyConsentModal } from '@/components/onboarding/privacy-consent-modal';
import { WelcomeGiftModal } from '@/components/onboarding/welcome-gift-modal';
import { useLaunchGates } from '@/hooks/use-launch-gates';

type HomeEntryOverlayProps = {
  /** 是否显示首页空态开始面板。 */
  showStartPanel: boolean;
};

/**
 * 首页入口覆盖层。
 * 承接首页空态开始面板、启动协议弹窗、新人礼包弹窗与设备识别弹层，
 * 现在作为 `home` 页面的覆盖层使用，而不再单独充当一个页面。
 */
export function HomeEntryOverlay({ showStartPanel }: HomeEntryOverlayProps) {
  const router = useRouter();
  const {
    isReady,
    privacyAccepted,
    welcomeGiftHandled,
    acceptPrivacy,
    markWelcomeGiftHandled,
  } = useLaunchGates();
  const [activeGate, setActiveGate] = useState<'privacy' | 'gift' | null>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [shouldRenderStartPanel, setShouldRenderStartPanel] = useState(showStartPanel);
  const [activeDeviceSheet, setActiveDeviceSheet] = useState<
    'unsupported' | 'not-detected' | null
  >(null);
  const [currentDeviceModel, setCurrentDeviceModel] = useState<string | null>(null);
  const gateRevealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gateTransitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPanelOpacity = useRef(new Animated.Value(showStartPanel ? 1 : 0)).current;
  const startPanelTranslateY = useRef(new Animated.Value(showStartPanel ? 0 : 10)).current;

  /**
   * 根据启动阶段持久化状态推导当前应该出现的门禁弹层。
   */
  const nextGate = useMemo(() => {
    if (!isReady) {
      return null;
    }

    if (!privacyAccepted) {
      return 'privacy';
    }

    if (!welcomeGiftHandled) {
      return 'gift';
    }

    return null;
  }, [isReady, privacyAccepted, welcomeGiftHandled]);

  useFocusEffect(
    useCallback(() => {
      if (!nextGate || isTransitioning) {
        return undefined;
      }

      gateRevealTimerRef.current = setTimeout(() => {
        setActiveGate((current) => current ?? nextGate);
      }, 120);

      return () => {
        if (gateRevealTimerRef.current) {
          clearTimeout(gateRevealTimerRef.current);
          gateRevealTimerRef.current = null;
        }
      };
    }, [isTransitioning, nextGate])
  );

  /**
   * 组件卸载时清理定时器，避免切页后残留门禁回调。
   */
  useEffect(() => {
    return () => {
      if (gateRevealTimerRef.current) {
        clearTimeout(gateRevealTimerRef.current);
      }

      if (gateTransitionTimerRef.current) {
        clearTimeout(gateTransitionTimerRef.current);
      }
    };
  }, []);

  /**
   * 首页空态层显隐过渡。
   * 删除最后一个设计时使用轻量淡入，避免从工艺页切回空态时出现突兀闪动。
   */
  useEffect(() => {
    if (showStartPanel) {
      setShouldRenderStartPanel(true);
      startPanelOpacity.stopAnimation();
      startPanelTranslateY.stopAnimation();
      startPanelOpacity.setValue(0);
      startPanelTranslateY.setValue(10);

      Animated.parallel([
        Animated.timing(startPanelOpacity, {
          toValue: 1,
          duration: 180,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(startPanelTranslateY, {
          toValue: 0,
          duration: 180,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();

      return;
    }

    if (!shouldRenderStartPanel) {
      return;
    }

    startPanelOpacity.stopAnimation();
    startPanelTranslateY.stopAnimation();

    Animated.parallel([
      Animated.timing(startPanelOpacity, {
        toValue: 0,
        duration: 120,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(startPanelTranslateY, {
        toValue: 6,
        duration: 120,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setShouldRenderStartPanel(false);
      }
    });
  }, [showStartPanel, shouldRenderStartPanel, startPanelOpacity, startPanelTranslateY]);

  /**
   * 关闭当前启动门禁，并在过渡动画期间阻止下一层立即出现。
   */
  const closeCurrentGate = useCallback((delay = 260) => {
    setActiveGate(null);
    setIsTransitioning(true);

    if (gateTransitionTimerRef.current) {
      clearTimeout(gateTransitionTimerRef.current);
    }

    gateTransitionTimerRef.current = setTimeout(() => {
      setIsTransitioning(false);
      gateTransitionTimerRef.current = null;
    }, delay);
  }, []);

  /**
   * 拒绝隐私协议时关闭弹层，并在 Android 上退出应用。
   */
  const handleRejectPrivacy = () => {
    closeCurrentGate();

    if (Platform.OS === 'android') {
      BackHandler.exitApp();
    }
  };

  /**
   * 同意隐私协议并写入本地状态。
   */
  const handleAcceptPrivacy = async () => {
    closeCurrentGate();
    await acceptPrivacy();
  };

  /**
   * 关闭新人礼包弹层并记录已处理状态。
   */
  const handleCloseWelcomeGift = async () => {
    closeCurrentGate();
    await markWelcomeGiftHandled();
  };

  /**
   * 打开服务协议页面。
   */
  const handleOpenAgreement = () => {
    closeCurrentGate();
    router.push('/service-agreement');
  };

  /**
   * 打开隐私政策页面。
   */
  const handleOpenPrivacy = () => {
    closeCurrentGate();
    router.push('/privacy-policy');
  };

  /**
   * 立即使用新人礼包并进入礼包详情页。
   */
  const handleUseWelcomeGift = async () => {
    closeCurrentGate();
    await markWelcomeGiftHandled();
    router.push('/welcome-gift');
  };

  /**
   * 根据系统机型识别结果打开对应的设备提示弹层。
   */
  const handleOpenUnsupportedDeviceSheet = (deviceModel: string | null) => {
    if (!isReady || nextGate || activeGate || isTransitioning) {
      return;
    }

    setCurrentDeviceModel(deviceModel);
    setActiveDeviceSheet(deviceModel ? 'unsupported' : 'not-detected');
  };

  /**
   * 关闭设备相关弹层。
   */
  const handleCloseDeviceSheet = () => {
    setActiveDeviceSheet(null);
  };

  /**
   * 进入机型选择页继续创作其他型号。
   */
  const handleDesignOtherModel = () => {
    setActiveDeviceSheet(null);
    router.push('/select-device-model');
  };

  /**
   * 手动打开机型选择页。
   */
  const handleSelectDeviceModel = () => {
    setActiveDeviceSheet(null);
    router.push('/select-device-model');
  };

  /**
   * 进入缺少机型登记页。
   */
  const handleRegisterDeviceModelEntry = () => {
    setActiveDeviceSheet(null);
    router.push('/missing-device-model');
  };

  return (
    <>
      {shouldRenderStartPanel ? (
        <Animated.View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            zIndex: 40,
            elevation: 12,
            opacity: startPanelOpacity,
            transform: [{ translateY: startPanelTranslateY }],
          }}>
          <View
            style={{
              flex: 1,
              backgroundColor: '#FFFFFF',
              justifyContent: 'center',
            }}>
            <HomeStartPanel
              disabled={!isReady || Boolean(nextGate) || Boolean(activeGate) || isTransitioning}
              onStartPress={handleOpenUnsupportedDeviceSheet}
            />
          </View>
        </Animated.View>
      ) : null}

      <UnsupportedDeviceSheet
        visible={activeDeviceSheet === 'unsupported'}
        currentModel={currentDeviceModel ?? '未识别机型'}
        onClose={handleCloseDeviceSheet}
        onRegisterModel={handleRegisterDeviceModelEntry}
        onDesignOtherModel={handleDesignOtherModel}
      />
      <DeviceNotDetectedSheet
        visible={activeDeviceSheet === 'not-detected'}
        onClose={handleCloseDeviceSheet}
        onSelectModel={handleSelectDeviceModel}
      />
      <PrivacyConsentModal
        visible={activeGate === 'privacy'}
        onReject={handleRejectPrivacy}
        onAccept={handleAcceptPrivacy}
        onOpenAgreement={handleOpenAgreement}
        onOpenPrivacy={handleOpenPrivacy}
      />
      <WelcomeGiftModal
        visible={activeGate === 'gift'}
        onDismiss={handleCloseWelcomeGift}
        onUse={handleUseWelcomeGift}
      />
    </>
  );
}
