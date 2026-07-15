import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  type ImageSourcePropType,
} from 'react-native';

// GIF 共 143 帧、约 4.77 秒；留出解码余量后再执行坍缩。
const FIRST_CYCLE_DURATION_MS = 5200;
const COLLAPSE_DURATION_MS = 420;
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
  const [gifLoaded, setGifLoaded] = useState(false);
  const dismissingRef = useRef(false);
  const dismissedRef = useRef(false);
  const progress = useRef(new Animated.Value(0)).current;

  const notifyDismissed = useCallback(() => {
    if (dismissedRef.current) {
      return;
    }

    dismissedRef.current = true;
    onDismissed();
  }, [onDismissed]);

  const handleGifLoaded = useCallback(() => {
    setGifLoaded(true);
    onReady?.();
  }, [onReady]);

  const handleGifLoadFailed = useCallback(() => {
    notifyDismissed();
  }, [notifyDismissed]);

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

  useEffect(() => {
    if (!gifLoaded) {
      return;
    }

    const timer = setTimeout(dismiss, FIRST_CYCLE_DURATION_MS);
    return () => clearTimeout(timer);
  }, [dismiss, gifLoaded]);

  return (
    <Animated.View
      pointerEvents="none"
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
        onError={handleGifLoadFailed}
        onLoad={handleGifLoaded}
        resizeMode="contain"
        source={RECOGNITION_GIF_SOURCE as ImageSourcePropType}
        style={{ width: '100%', height: '100%' }}
      />
    </Animated.View>
  );
}
