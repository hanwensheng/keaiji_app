import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Platform, ScrollView } from 'react-native';

import { DeviceNotDetectedSheet } from '@/components/home/device-not-detected-sheet';
import { HomeStartPanel } from '@/components/home/home-start-panel';
import { UnsupportedDeviceSheet } from '@/components/home/unsupported-device-sheet';
import { PrivacyConsentModal } from '@/components/onboarding/privacy-consent-modal';
import { WelcomeGiftModal } from '@/components/onboarding/welcome-gift-modal';
import { ThemedView } from '@/components/themed-view';
import { useLaunchGates } from '@/hooks/use-launch-gates';

/**
 * 首页。
 * 承载启动门禁弹层与首页主入口。
 */
export default function HomeScreen() {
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
  const [activeDeviceSheet, setActiveDeviceSheet] = useState<'unsupported' | 'not-detected' | null>(null);
  const gateRevealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gateTransitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * 根据持久化门禁状态推导当前应该展示的启动弹层。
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
   * 页面卸载时清理所有门禁相关定时器，避免切页后残留状态回调。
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

  const showPrivacyModal = activeGate === 'privacy';
  const showWelcomeGiftModal = activeGate === 'gift';

  /**
   * 关闭当前启动弹层，并在动画结束前阻止下一层立即出现。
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
   * 关闭新人礼包弹层并记录处理状态。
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
   * 领取新人礼包并进入礼包详情页。
   */
  const handleUseWelcomeGift = async () => {
    closeCurrentGate();
    await markWelcomeGiftHandled();
    router.push('/welcome-gift');
  };

  /**
   * 打开当前机型暂不支持的提示弹层。
   */
  const handleOpenUnsupportedDeviceSheet = () => {
    setActiveDeviceSheet('unsupported');
  };

  /**
   * 关闭首页设备相关弹层。
   */
  const handleCloseDeviceSheet = () => {
    setActiveDeviceSheet(null);
  };

  /**
   * 进入机型选择页继续创作。
   */
  const handleDesignOtherModel = () => {
    setActiveDeviceSheet(null);
    router.push('/select-device-model');
  };

  /**
   * 进入机型选择页手动选择机型。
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
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        style={{ backgroundColor: '#FFFFFF' }}
        contentContainerStyle={{
          flexGrow: 1,
        }}>
        <ThemedView style={{ flex: 1, justifyContent: 'center' }}>
          <HomeStartPanel onStartPress={handleOpenUnsupportedDeviceSheet} />
        </ThemedView>
      </ScrollView>

      <UnsupportedDeviceSheet
        visible={activeDeviceSheet === 'unsupported'}
        currentModel="iPhone 12"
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
        visible={showPrivacyModal}
        onReject={handleRejectPrivacy}
        onAccept={handleAcceptPrivacy}
        onOpenAgreement={handleOpenAgreement}
        onOpenPrivacy={handleOpenPrivacy}
      />
      <WelcomeGiftModal
        visible={showWelcomeGiftModal}
        onDismiss={handleCloseWelcomeGift}
        onUse={handleUseWelcomeGift}
      />
    </>
  );
}
