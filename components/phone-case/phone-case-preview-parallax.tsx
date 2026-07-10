import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
} from 'react-native-reanimated';

import { useDeviceTiltParallax } from '@/hooks/use-device-tilt-parallax';

type PreviewParallaxState = {
  active: boolean;
  tiltX: SharedValue<number>;
  tiltY: SharedValue<number>;
};

type PreviewParallaxLayerProps = {
  parallax: PreviewParallaxState;
  distance: number;
  rotationDegrees?: number;
  scale?: number;
  pointerEvents?: 'auto' | 'none' | 'box-none' | 'box-only';
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

type PreviewParallaxFrameProps = {
  enabled?: boolean;
  shadow?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
};

export function usePhoneCasePreviewParallax(enabled = true): PreviewParallaxState {
  const reduceMotion = useReducedMotion();
  const active = enabled && !reduceMotion;
  const { tiltX, tiltY } = useDeviceTiltParallax(active);

  return { active, tiltX, tiltY };
}

export function usePhoneCasePreviewParallaxLayerStyle(
  parallax: PreviewParallaxState,
  distance: number,
  rotationDegrees = 0.28,
  scale = 1.012
) {
  return useAnimatedStyle(() => {
    if (!parallax.active) {
      return { transform: [] };
    }

    return {
      transform: [
        { translateX: parallax.tiltX.value * distance },
        { translateY: parallax.tiltY.value * distance },
        { rotateZ: `${parallax.tiltX.value * rotationDegrees}deg` },
        { scale },
      ],
    };
  }, [distance, parallax.active, rotationDegrees, scale]);
}

export function PhoneCasePreviewParallaxShadow({ parallax }: { parallax: PreviewParallaxState }) {
  const shadowStyle = useAnimatedStyle(() => ({
    opacity: parallax.active
      ? 0.18 + (Math.abs(parallax.tiltX.value) + Math.abs(parallax.tiltY.value)) * 0.035
      : 0,
    transform: [
      { translateX: parallax.active ? -parallax.tiltX.value * 12 : 0 },
      { translateY: parallax.active ? 9 - parallax.tiltY.value * 12 : 0 },
      { scale: 0.88 },
    ],
  }), [parallax.active]);

  if (!parallax.active) {
    return null;
  }

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          left: '16%',
          right: '16%',
          top: '16%',
          bottom: '10%',
          borderRadius: 28,
          backgroundColor: 'rgba(0,0,0,0.46)',
        },
        shadowStyle,
      ]}
    />
  );
}

export function PhoneCasePreviewParallaxLayer({
  parallax,
  distance,
  rotationDegrees,
  scale,
  pointerEvents,
  style,
  children,
}: PreviewParallaxLayerProps) {
  const layerStyle = usePhoneCasePreviewParallaxLayerStyle(
    parallax,
    distance,
    rotationDegrees,
    scale
  );

  return (
    <Animated.View pointerEvents={pointerEvents} style={[style, layerStyle]}>
      {children}
    </Animated.View>
  );
}

export function PhoneCasePreviewParallaxFrame({
  enabled = true,
  shadow = true,
  style,
  contentStyle,
  children,
}: PreviewParallaxFrameProps) {
  const parallax = usePhoneCasePreviewParallax(enabled);

  return (
    <View style={[{ position: 'relative' }, style]}>
      {shadow ? <PhoneCasePreviewParallaxShadow parallax={parallax} /> : null}
      <PhoneCasePreviewParallaxLayer
        parallax={parallax}
        distance={5.5}
        rotationDegrees={0.34}
        scale={1.012}
        style={[{ flex: 1, overflow: 'hidden' }, contentStyle]}>
        {children}
      </PhoneCasePreviewParallaxLayer>
    </View>
  );
}
