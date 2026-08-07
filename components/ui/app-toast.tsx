import { useEffect, useRef, useState } from 'react';
import { Animated, Text, View } from 'react-native';

import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';

type AppToastProps = {
  /** 是否展示提醒。 */
  visible: boolean;
  /** 提醒文案。 */
  message?: string;
  /** 距离底部的偏移量。 */
  bottomOffset?: number;
};

/**
 * 轻量级全局风格提示条。
 * 用于替代当前项目中缺失的原生 Toast 组件，统一承接弱提醒场景。
 */
export function AppToast({
  visible,
  message,
  bottomOffset,
}: AppToastProps) {
  const { scaleSize } = useDesignScale();
  const bottomSafeSpacing = useBottomSafeSpacing();
  const [mounted, setMounted] = useState(visible && Boolean(message));
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(12)).current;

  useEffect(() => {
    if (visible && message) {
      setMounted(true);
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
      return;
    }

    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 12,
        duration: 160,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setMounted(false);
      }
    });
  }, [message, opacity, translateY, visible]);

  if (!mounted || !message) {
    return null;
  }

  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        ...(bottomOffset === undefined
          ? {
              top: 0,
              bottom: 0,
              justifyContent: 'center' as const,
            }
          : {
              bottom: bottomOffset + bottomSafeSpacing,
            }),
        alignItems: 'center',
        zIndex: 40,
      }}>
      <Animated.View
        style={{
          maxWidth: scaleSize(280),
          minHeight: scaleSize(40),
          paddingHorizontal: scaleSize(18),
          paddingVertical: scaleSize(11),
          borderRadius: scaleSize(20),
          backgroundColor: 'rgba(34, 34, 34, 0.94)',
          opacity,
          transform: [{ translateY }],
          shadowColor: '#000000',
          shadowOpacity: 0.12,
          shadowRadius: scaleSize(12),
          shadowOffset: { width: 0, height: scaleSize(4) },
          elevation: 5,
        }}>
        <Text
          style={{
            color: '#FFFFFF',
            fontSize: scaleSize(13),
            fontWeight: '500',
            textAlign: 'center',
          }}>
          {message}
        </Text>
      </Animated.View>
    </View>
  );
}
