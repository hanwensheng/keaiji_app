import { Asset } from 'expo-asset';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  type ImageSourcePropType,
  PanResponder,
  Pressable,
  View,
} from 'react-native';

const FIRST_CYCLE_DURATION_MS = 5000;
const COLLAPSE_DURATION_MS = 420;
const SWIPE_ACTIVATION_DISTANCE = 8;
const GIF_PRELOAD_TIMEOUT_MS = 3000;
const GIF_RENDER_TIMEOUT_MS = 8000;
const RECOGNITION_GIF_SOURCE = require('@/assets/images/home-device-recognition.gif');
const DISMISS_HINT_RING_SIZE_RATIO = 0.16;
const DISMISS_HINT_BOTTOM_OFFSET_RATIO = 0.08;
const DISMISS_HINT_COLOR = '#333333';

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
  const [canDismiss, setCanDismiss] = useState(false);
  const [gifLoaded, setGifLoaded] = useState(false);
  const [gifSource, setGifSource] = useState<ImageSourcePropType | null>(null);
  const dismissingRef = useRef(false);
  const dismissedRef = useRef(false);
  const progress = useRef(new Animated.Value(0)).current;
  const hintProgress = useRef(new Animated.Value(0)).current;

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

  useEffect(() => {
    if (!gifLoaded) {
      return;
    }

    const timer = setTimeout(() => {
      setCanDismiss(true);
    }, FIRST_CYCLE_DURATION_MS);

    return () => clearTimeout(timer);
  }, [gifLoaded]);

  useEffect(() => {
    if (!canDismiss) {
      hintProgress.setValue(0);
      return;
    }

    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(hintProgress, {
          toValue: 1,
          duration: 920,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(hintProgress, {
          toValue: 0,
          duration: 920,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ])
    );

    animation.start();

    return () => {
      animation.stop();
      hintProgress.setValue(0);
    };
  }, [canDismiss, hintProgress]);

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
    if (!gifSource || gifLoaded) {
      return;
    }

    const renderTimer = setTimeout(() => {
      notifyDismissed();
    }, GIF_RENDER_TIMEOUT_MS);

    return () => clearTimeout(renderTimer);
  }, [gifLoaded, gifSource, notifyDismissed]);

  const dismiss = useCallback(() => {
    if (!canDismiss || dismissingRef.current) {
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
  }, [canDismiss, notifyDismissed, progress]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) =>
          canDismiss &&
          Math.max(Math.abs(gestureState.dx), Math.abs(gestureState.dy)) >= SWIPE_ACTIVATION_DISTANCE,
        onPanResponderRelease: dismiss,
        onPanResponderTerminate: dismiss,
      }),
    [canDismiss, dismiss]
  );

  if (!gifSource) {
    return null;
  }

  const ringSize = Math.min(width, height) * DISMISS_HINT_RING_SIZE_RATIO;
  const innerRingSize = ringSize * 0.62;

  return (
    <Animated.View
      {...panResponder.panHandlers}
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
      <Pressable
        accessibilityRole="button"
        disabled={!canDismiss}
        onPress={dismiss}
        style={{ width: '100%', height: '100%' }}>
        <View pointerEvents="none" style={{ width: '100%', height: '100%' }}>
          <Image
            onError={handleGifLoadFailed}
            onLoad={handleGifLoaded}
            resizeMode="contain"
            source={gifSource}
            style={{ width: '100%', height: '100%' }}
          />
          {canDismiss ? (
            <Animated.View
              style={{
                position: 'absolute',
                bottom: height * DISMISS_HINT_BOTTOM_OFFSET_RATIO,
                left: (width - ringSize) / 2,
                width: ringSize,
                height: ringSize,
                borderRadius: ringSize / 2,
                borderWidth: Math.max(ringSize * 0.055, 3),
                borderColor: DISMISS_HINT_COLOR,
                backgroundColor: 'rgba(51, 51, 51, 0.12)',
                alignItems: 'center',
                justifyContent: 'center',
                shadowColor: '#000000',
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.48,
                shadowRadius: 6,
                elevation: 8,
                opacity: hintProgress.interpolate({
                  inputRange: [0, 0.5, 1],
                  outputRange: [0.66, 1, 0.66],
                }),
                transform: [
                  {
                    scale: hintProgress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.9, 1.18],
                    }),
                  },
                ],
              }}>
              <Animated.View
                style={{
                  width: innerRingSize,
                  height: innerRingSize,
                  borderRadius: innerRingSize / 2,
                  borderWidth: Math.max(innerRingSize * 0.055, 2),
                  borderColor: DISMISS_HINT_COLOR,
                  backgroundColor: 'rgba(0, 0, 0, 0.16)',
                  opacity: hintProgress.interpolate({
                    inputRange: [0, 0.5, 1],
                    outputRange: [1, 0.64, 1],
                  }),
                  transform: [
                    {
                      scale: hintProgress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [1.12, 0.82],
                      }),
                    },
                  ],
                }}
              />
            </Animated.View>
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}
