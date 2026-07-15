import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  type ImageSourcePropType,
  Platform,
} from 'react-native';
import { WebView } from 'react-native-webview';

const AUTO_COLLAPSE_DELAY_MS = 5000;
const COLLAPSE_DURATION_MS = 420;
const GIF_PRELOAD_TIMEOUT_MS = 3000;
const GIF_RENDER_TIMEOUT_MS = 8000;
const RECOGNITION_GIF_SOURCE = require('@/assets/images/home-device-recognition.gif');

function createIosGifHtml(base64Gif: string) {
  return `<!doctype html>
<html>
<head>
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
  <style>
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: transparent;
    }
    img {
      display: block;
      width: 100vw;
      height: 100vh;
      object-fit: contain;
    }
  </style>
</head>
<body>
  <img src="data:image/gif;base64,${base64Gif}" />
</body>
</html>`;
}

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
  const [iosGifHtml, setIosGifHtml] = useState<string | null>(null);
  const dismissingRef = useRef(false);
  const dismissedRef = useRef(false);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (Platform.OS === 'ios') {
      let cancelled = false;

      void Asset.fromModule(RECOGNITION_GIF_SOURCE)
        .downloadAsync()
        .then((asset) => {
          const localUri = asset.localUri ?? asset.uri;

          if (!localUri) {
            throw new Error('home recognition gif local uri is empty');
          }

          return FileSystem.readAsStringAsync(localUri, {
            encoding: FileSystem.EncodingType.Base64,
          });
        })
        .then((base64Gif) => {
          if (!cancelled) {
            setIosGifHtml(createIosGifHtml(base64Gif));
          }
        })
        .catch(() => {
          if (!cancelled) {
            setGifSource(RECOGNITION_GIF_SOURCE);
          }
        });

      return () => {
        cancelled = true;
      };
    }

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

  const handleGifLoaded = useCallback(() => {
    setGifLoaded(true);
    onReady?.();
  }, [onReady]);

  const handleGifLoadFailed = useCallback(() => {
    if (gifSource !== RECOGNITION_GIF_SOURCE) {
      setGifSource(RECOGNITION_GIF_SOURCE);
      return;
    }

    notifyDismissed();
  }, [gifSource, notifyDismissed]);

  const handleIosGifLoadFailed = useCallback(() => {
    setIosGifHtml(null);
    setGifSource(RECOGNITION_GIF_SOURCE);
  }, []);

  useEffect(() => {
    if (!gifLoaded) {
      return;
    }

    const timer = setTimeout(dismiss, AUTO_COLLAPSE_DELAY_MS);

    return () => clearTimeout(timer);
  }, [dismiss, gifLoaded]);

  useEffect(() => {
    if ((!gifSource && !iosGifHtml) || gifLoaded) {
      return;
    }

    const renderTimer = setTimeout(() => {
      notifyDismissed();
    }, GIF_RENDER_TIMEOUT_MS);

    return () => clearTimeout(renderTimer);
  }, [gifLoaded, gifSource, iosGifHtml, notifyDismissed]);

  if (!gifSource && !iosGifHtml) {
    return null;
  }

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
      {iosGifHtml ? (
        <WebView
          originWhitelist={['*']}
          scrollEnabled={false}
          bounces={false}
          javaScriptEnabled={false}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          source={{ html: iosGifHtml }}
          onError={handleIosGifLoadFailed}
          onHttpError={handleIosGifLoadFailed}
          onLoadEnd={handleGifLoaded}
          containerStyle={{ backgroundColor: 'transparent' }}
          style={{
            width: '100%',
            height: '100%',
            backgroundColor: 'transparent',
          }}
        />
      ) : gifSource ? (
        <Image
          onError={handleGifLoadFailed}
          onLoad={handleGifLoaded}
          resizeMode="contain"
          source={gifSource}
          style={{ width: '100%', height: '100%' }}
        />
      ) : null}
    </Animated.View>
  );
}
