import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';

const STORAGE_KEYS = {
  privacyAccepted: 'launch_gate_privacy_accepted',
  welcomeGiftHandled: 'launch_gate_welcome_gift_handled',
};

/**
 * 将启动门禁标记写入本地存储，并同步更新内存态。
 */
async function persistLaunchGateFlag(
  storageKey: string,
  setState: (value: boolean) => void
) {
  await AsyncStorage.setItem(storageKey, 'true');
  setState(true);
}

/**
 * 启动阶段弹层门禁状态管理。
 * 负责隐私协议、新人礼包等一次性展示逻辑的持久化。
 */
export function useLaunchGates() {
  const [isReady, setIsReady] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [welcomeGiftHandled, setWelcomeGiftHandled] = useState(false);
  const acceptedPrivacyOverrideRef = useRef(false);
  const handledWelcomeGiftOverrideRef = useRef(false);

  const loadFlags = useCallback(async () => {
    setIsReady(false);

    try {
      const values = await AsyncStorage.multiGet([
        STORAGE_KEYS.privacyAccepted,
        STORAGE_KEYS.welcomeGiftHandled,
      ]);
      const map = Object.fromEntries(values);

      setPrivacyAccepted(
        acceptedPrivacyOverrideRef.current || map[STORAGE_KEYS.privacyAccepted] === 'true'
      );
      setWelcomeGiftHandled(
        handledWelcomeGiftOverrideRef.current || map[STORAGE_KEYS.welcomeGiftHandled] === 'true'
      );
    } finally {
      setIsReady(true);
    }
  }, []);

  /**
   * 首次挂载时读取本地持久化标记。
   */
  useEffect(() => {
    void loadFlags();
  }, [loadFlags]);

  useFocusEffect(
    useCallback(() => {
      void loadFlags();
    }, [loadFlags])
  );

  /**
   * 标记用户已同意隐私协议。
   */
  const acceptPrivacy = async () => {
    acceptedPrivacyOverrideRef.current = true;
    setPrivacyAccepted(true);
    await persistLaunchGateFlag(STORAGE_KEYS.privacyAccepted, setPrivacyAccepted);
  };

  /**
   * 标记新人礼包弹层已处理，避免重复弹出。
   */
  const markWelcomeGiftHandled = async () => {
    handledWelcomeGiftOverrideRef.current = true;
    setWelcomeGiftHandled(true);
    await persistLaunchGateFlag(STORAGE_KEYS.welcomeGiftHandled, setWelcomeGiftHandled);
  };

  return {
    isReady,
    privacyAccepted,
    welcomeGiftHandled,
    acceptPrivacy,
    markWelcomeGiftHandled,
  };
}
