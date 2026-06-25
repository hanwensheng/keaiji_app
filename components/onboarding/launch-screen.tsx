import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Text, View } from 'react-native';
import { exitApp } from 'keaiji-exit-app';

import { PrivacyConsentModal } from '@/components/onboarding/privacy-consent-modal';

const PRIVACY_ACCEPTED_KEY = 'launch_gate_privacy_accepted';

const LAUNCH_SPLASH_IMAGE_SIZE = 200;
const LAUNCH_BRAND_TEXT = '壳爱记';
const LAUNCH_BRAND_TEXT_OFFSET = 24;

export function LaunchScreen() {
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const acceptingRef = useRef(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(PRIVACY_ACCEPTED_KEY).then((value) => {
      if (!active) return;
      if (value === 'true') {
        setPrivacyAccepted(true);
      } else {
        setModalVisible(true);
      }
      setChecked(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (checked && privacyAccepted) {
      router.replace('/home');
    }
  }, [checked, privacyAccepted, router]);

  const handleAccept = useCallback(async () => {
    if (acceptingRef.current) return;
    acceptingRef.current = true;
    setModalVisible(false);
    try {
      await AsyncStorage.setItem(PRIVACY_ACCEPTED_KEY, 'true');
      setPrivacyAccepted(true);
    } catch {
      acceptingRef.current = false;
      setModalVisible(true);
    }
  }, []);

  const handleReject = useCallback(() => {
    exitApp();
  }, []);

  // Re-show the modal when returning from a legal page (if still not accepted)
  useFocusEffect(
    useCallback(() => {
      if (checked && !privacyAccepted) {
        setModalVisible(true);
      }
    }, [checked, privacyAccepted])
  );

  const handleOpenAgreement = useCallback(() => {
    setModalVisible(false);
    router.push('/service-agreement');
  }, [router]);

  const handleOpenPrivacy = useCallback(() => {
    setModalVisible(false);
    router.push('/privacy-policy');
  }, [router]);

  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#FFFFFF',
      }}>
      <Image
        source={require('@/assets/desktop-icons/keaiji-logo-256.png')}
        resizeMode="contain"
        style={{
          width: LAUNCH_SPLASH_IMAGE_SIZE,
          height: LAUNCH_SPLASH_IMAGE_SIZE,
        }}
      />
      <Text
        style={{
          position: 'absolute',
          top: '50%',
          marginTop: LAUNCH_SPLASH_IMAGE_SIZE / 2 + LAUNCH_BRAND_TEXT_OFFSET,
          color: '#222222',
          fontSize: 22,
          fontWeight: '600',
          letterSpacing: 2,
        }}>
        {LAUNCH_BRAND_TEXT}
      </Text>

      <PrivacyConsentModal
        visible={modalVisible}
        onReject={handleReject}
        onAccept={handleAccept}
        onOpenAgreement={handleOpenAgreement}
        onOpenPrivacy={handleOpenPrivacy}
      />
    </View>
  );
}
