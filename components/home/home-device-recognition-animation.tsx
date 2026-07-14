import { Asset } from 'expo-asset';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
  type ImageSourcePropType,
} from 'react-native';

const FIRST_CYCLE_DURATION_MS = 5000;
const GIF_PRELOAD_TIMEOUT_MS = 3000;
const GIF_RENDER_TIMEOUT_MS = 8000;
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
  const [gifSource, setGifSource] = useState<ImageSourcePropType | null>(null);
  const dismissedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let sourceResolved = false;
    const preloadTimer = setTimeout(() => {
      if (!cancelled && !sourceResolved) {
        sourceResolved = true;
        setGifSource(RECOGNITION_GIF_SOURCE);
      }
    }, GIF_PRELOAD_TIMEOUT_MS);

    void Asset.fromModule(RECOGNITION_GIF_SOURCE)
      .downloadAsync()
      .then((asset) => {
        if (!cancelled && !sourceResolved) {
          sourceResolved = true;
          setGifSource(asset.localUri ? { uri: asset.localUri } : RECOGNITION_GIF_SOURCE);
        }
      })
      .catch(() => {
        if (!cancelled && !sourceResolved) {
          sourceResolved = true;
          setGifSource(RECOGNITION_GIF_SOURCE);
        }
      });

    return () => {
      cancelled = true;
      clearTimeout(preloadTimer);
    };
  }, []);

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

  useEffect(() => {
    if (!gifLoaded) {
      return;
    }

    const timer = setTimeout(() => {
      notifyDismissed();
    }, FIRST_CYCLE_DURATION_MS);

    return () => clearTimeout(timer);
  }, [gifLoaded, notifyDismissed]);

  useEffect(() => {
    if (!gifSource || gifLoaded) {
      return;
    }

    const renderTimer = setTimeout(() => {
      notifyDismissed();
    }, GIF_RENDER_TIMEOUT_MS);

    return () => clearTimeout(renderTimer);
  }, [gifLoaded, gifSource, notifyDismissed]);

  if (!gifSource) {
    return null;
  }

  return (
    <Image
      onError={handleGifLoadFailed}
      onLoad={handleGifLoaded}
      resizeMode="contain"
      source={gifSource}
      style={{
        position: 'absolute',
        top,
        left,
        width,
        height,
        zIndex: 10,
      }}
    />
  );
}
