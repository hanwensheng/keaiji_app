import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  type ImageSourcePropType,
} from 'react-native';

import {
  preloadDeviceRecognitionGif,
  retryDeviceRecognitionGif,
} from '@/features/home-entry-animation/recognition-gif';

const AUTO_DISMISS_TOTAL_MS = 4000;
const COLLAPSE_DURATION_MS = 420;
const AUTO_COLLAPSE_DELAY_MS = Math.max(0, AUTO_DISMISS_TOTAL_MS - COLLAPSE_DURATION_MS);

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
  const [gifSource, setGifSource] = useState<ImageSourcePropType | null>(null);
  const [imageRetryKey, setImageRetryKey] = useState(0);
  const dismissingRef = useRef(false);
  const dismissedRef = useRef(false);
  const readyNotifiedRef = useRef(false);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let active = true;

    void preloadDeviceRecognitionGif().then(({ source }) => {
      if (active) {
        setGifSource(source);
      }
    });

    return () => {
      active = false;
    };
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

  const retryGifRender = useCallback(() => {
    if (dismissedRef.current || readyNotifiedRef.current) {
      return;
    }

    void retryDeviceRecognitionGif().then(({ source }) => {
      if (!dismissedRef.current && !readyNotifiedRef.current) {
        setGifSource(source);
        setImageRetryKey((current) => current + 1);
      }
    });
  }, []);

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
      {gifSource ? (
        <Image
          key={imageRetryKey}
          onError={retryGifRender}
          onLoad={markGifReady}
          resizeMode="contain"
          source={gifSource}
          style={{ width: '100%', height: '100%' }}
        />
      ) : null}
    </Animated.View>
  );
}
