import { Asset } from 'expo-asset';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
} from 'react-native';

const AUTO_COLLAPSE_DELAY_MS = 6000;
const COLLAPSE_DURATION_MS = 420;
const GIF_READY_FALLBACK_MS = 600;
const RECOGNITION_GIF_SOURCE = require('@/assets/images/home-device-recognition.gif');

type HomeDeviceRecognitionAnimationProps = {
  width: number;
  height: number;
  top?: number;
  left?: number;
  onReady?: () => void;
  onDismissed: () => void;
};

export function HomeDeviceRecognitionAnimation({
  width,
  height,
  top = 0,
  left = 0,
  onReady,
  onDismissed,
}: HomeDeviceRecognitionAnimationProps) {
  const [gifReady, setGifReady] = useState(false);
  const dismissingRef = useRef(false);
  const dismissedRef = useRef(false);
  const readyNotifiedRef = useRef(false);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    void Asset.fromModule(RECOGNITION_GIF_SOURCE).downloadAsync().catch(() => undefined);
  }, []);

  const notifyDismissed = useCallback(() => {
    if (dismissedRef.current) {
      return;
    }

    dismissedRef.current = true;
    onDismissed();
  }, [onDismissed]);

  const dismiss = useCallback(() => {
    if (dismissingRef.current) {
      return;
    }

    dismissingRef.current = true;
    Animated.timing(progress, {
      toValue: 1,
      duration: COLLAPSE_DURATION_MS,
      easing: Easing.in(Easing.back(1.15)),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        notifyDismissed();
      }
    });
  }, [notifyDismissed, progress]);

  const markGifReady = useCallback(() => {
    if (readyNotifiedRef.current) {
      return;
    }

    readyNotifiedRef.current = true;
    setGifReady(true);
    onReady?.();
  }, [onReady]);

  useEffect(() => {
    const timer = setTimeout(markGifReady, GIF_READY_FALLBACK_MS);

    return () => clearTimeout(timer);
  }, [markGifReady]);

  useEffect(() => {
    if (!gifReady) {
      return;
    }

    const timer = setTimeout(dismiss, AUTO_COLLAPSE_DELAY_MS);

    return () => clearTimeout(timer);
  }, [dismiss, gifReady]);

  return (
    <Animated.View
      style={{
        position: 'absolute',
        top,
        left,
        width,
        height,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: progress.interpolate({ inputRange: [0, 0.72, 1], outputRange: [1, 0.88, 0] }),
        transform: [
          {
            scale: progress.interpolate({ inputRange: [0, 0.55, 1], outputRange: [1, 0.72, 0.02] }),
          },
        ],
        zIndex: 10,
      }}>
      <Image
        onLoad={markGifReady}
        resizeMode="contain"
        source={RECOGNITION_GIF_SOURCE}
        style={{ width: '100%', height: '100%' }}
      />
    </Animated.View>
  );
}
