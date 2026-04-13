import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

const STORAGE_KEYS = {
  privacyAccepted: 'launch_gate_privacy_accepted',
  welcomeGiftHandled: 'launch_gate_welcome_gift_handled',
};

export function useLaunchGates() {
  const [isReady, setIsReady] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [welcomeGiftHandled, setWelcomeGiftHandled] = useState(false);

  useEffect(() => {
    let mounted = true;

    async function loadFlags() {
      try {
        const values = await AsyncStorage.multiGet([
          STORAGE_KEYS.privacyAccepted,
          STORAGE_KEYS.welcomeGiftHandled,
        ]);

        if (!mounted) {
          return;
        }

        const map = Object.fromEntries(values);
        setPrivacyAccepted(map[STORAGE_KEYS.privacyAccepted] === 'true');
        setWelcomeGiftHandled(map[STORAGE_KEYS.welcomeGiftHandled] === 'true');
      } finally {
        if (mounted) {
          setIsReady(true);
        }
      }
    }

    void loadFlags();

    return () => {
      mounted = false;
    };
  }, []);

  const acceptPrivacy = async () => {
    await AsyncStorage.setItem(STORAGE_KEYS.privacyAccepted, 'true');
    setPrivacyAccepted(true);
  };

  const markWelcomeGiftHandled = async () => {
    await AsyncStorage.setItem(STORAGE_KEYS.welcomeGiftHandled, 'true');
    setWelcomeGiftHandled(true);
  };

  return {
    isReady,
    privacyAccepted,
    welcomeGiftHandled,
    acceptPrivacy,
    markWelcomeGiftHandled,
  };
}
