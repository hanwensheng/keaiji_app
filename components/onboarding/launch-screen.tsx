import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, BackHandler, Image, Platform, Text, View } from 'react-native';

import { PrivacyConsentModal } from '@/components/onboarding/privacy-consent-modal';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useLaunchGates } from '@/hooks/use-launch-gates';

/**
 * App 启动页。
 * 首次启动时承接隐私协议确认，确认后再进入首页开始创作。
 */
export function LaunchScreen() {
  const router = useRouter();
  const { height, scaleSize } = useDesignScale();
  const { isReady, privacyAccepted, acceptPrivacy } = useLaunchGates();
  const [isOpeningLegalPage, setIsOpeningLegalPage] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setIsOpeningLegalPage(false);
    }, [])
  );

  useEffect(() => {
    if (isReady && privacyAccepted) {
      router.replace('/home');
    }
  }, [isReady, privacyAccepted, router]);

  const handleRejectPrivacy = () => {
    if (Platform.OS === 'ios') {
      Alert.alert('提示', '需要同意隐私协议后才能继续使用壳爱记。');
      return;
    }

    BackHandler.exitApp();
  };

  const handleAcceptPrivacy = async () => {
    await acceptPrivacy();
    router.replace('/home');
  };

  const handleOpenAgreement = () => {
    setIsOpeningLegalPage(true);
    requestAnimationFrame(() => router.push('/service-agreement'));
  };

  const handleOpenPrivacy = () => {
    setIsOpeningLegalPage(true);
    requestAnimationFrame(() => router.push('/privacy-policy'));
  };

  const showPrivacyConsent = isReady && !privacyAccepted && !isOpeningLegalPage;
  const logoTopOffset = Math.max(scaleSize(276), height * 0.34);

  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        backgroundColor: '#FFFEF2',
      }}>
      <View
        style={{
          position: 'absolute',
          top: logoTopOffset,
          alignItems: 'center',
        }}>
        <Image
          source={require('@/assets/images/splash-icon.png')}
          resizeMode="contain"
          style={{
            width: scaleSize(110),
            height: scaleSize(110),
          }}
        />
        <Text
          style={{
            marginTop: scaleSize(18),
            color: '#111111',
            fontSize: scaleSize(17),
            lineHeight: scaleSize(24),
            fontWeight: '400',
          }}>
          壳爱记
        </Text>
      </View>

      <PrivacyConsentModal
        visible={showPrivacyConsent}
        onReject={handleRejectPrivacy}
        onAccept={handleAcceptPrivacy}
        onOpenAgreement={handleOpenAgreement}
        onOpenPrivacy={handleOpenPrivacy}
      />
    </View>
  );
}
