import { useFocusEffect, Link } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, Text, View } from 'react-native';

import { PrivacyConsentModal } from '@/components/onboarding/privacy-consent-modal';
import { WelcomeGiftModal } from '@/components/onboarding/welcome-gift-modal';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useLaunchGates } from '@/hooks/use-launch-gates';

export default function HomeScreen() {
  const {
    isReady,
    privacyAccepted,
    welcomeGiftHandled,
    acceptPrivacy,
    markWelcomeGiftHandled,
  } = useLaunchGates();
  const [activeGate, setActiveGate] = useState<'privacy' | 'gift' | null>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);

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

      const timer = setTimeout(() => {
        setActiveGate((current) => current ?? nextGate);
      }, 120);

      return () => {
        clearTimeout(timer);
      };
    }, [isTransitioning, nextGate])
  );

  const showPrivacyModal = activeGate === 'privacy';
  const showWelcomeGiftModal = activeGate === 'gift';

  const closeCurrentGate = useCallback((delay = 260) => {
    setActiveGate(null);
    setIsTransitioning(true);

    const timer = setTimeout(() => {
      setIsTransitioning(false);
    }, delay);

    return () => clearTimeout(timer);
  }, []);

  const handleRejectPrivacy = () => {
    closeCurrentGate();

    if (Platform.OS === 'android') {
      BackHandler.exitApp();
    }
  };

  const handleAcceptPrivacy = async () => {
    closeCurrentGate();
    await acceptPrivacy();
  };

  const handleCloseWelcomeGift = async () => {
    closeCurrentGate();
    await markWelcomeGiftHandled();
  };

  const handleOpenAgreement = () => {
    closeCurrentGate();
  };

  const handleOpenPrivacy = () => {
    closeCurrentGate();
  };

  return (
    <>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          padding: 20,
          gap: 18,
        }}>
        <ThemedView style={{ gap: 18 }}>
          <View
            style={{
              borderRadius: 28,
              padding: 24,
              backgroundColor: '#F4F0EA',
              gap: 14,
            }}>
            <Text style={{ fontSize: 34 }}>🎨</Text>
            <ThemedText variant="title">首页</ThemedText>
            <ThemedText selectable>
              这里是首页入口，已经接入首次协议提示和新人礼包弹窗流程，后续可以继续承接推荐内容、活动卡片和快捷功能区。
            </ThemedText>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Pressable
                style={{
                  flex: 1,
                  borderRadius: 12,
                  backgroundColor: '#111111',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingVertical: 14,
                }}>
                <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '600' }}>开始创作</Text>
              </Pressable>

              <Link href="/welcome-gift" asChild>
                <Pressable
                  style={{
                    flex: 1,
                    borderRadius: 12,
                    backgroundColor: '#FFFFFF',
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingVertical: 14,
                    borderWidth: 1,
                    borderColor: '#E5E5E5',
                  }}>
                  <Text style={{ color: '#222222', fontSize: 15, fontWeight: '600' }}>查看礼包</Text>
                </Pressable>
              </Link>
            </View>
          </View>
        </ThemedView>
      </ScrollView>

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
        onUse={handleCloseWelcomeGift}
      />
    </>
  );
}
