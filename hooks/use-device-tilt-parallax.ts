import { useIsFocused } from '@react-navigation/native';
import { DeviceMotion, type DeviceMotionMeasurement } from 'expo-sensors';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useSharedValue, withTiming } from 'react-native-reanimated';

const SENSOR_UPDATE_INTERVAL_MS = 50;
const MAX_TILT_RADIANS = 0.32;
const SMOOTHING_FACTOR = 0.2;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function normalizeAngleDelta(value: number) {
  let normalized = value;

  while (normalized > Math.PI) {
    normalized -= Math.PI * 2;
  }

  while (normalized < -Math.PI) {
    normalized += Math.PI * 2;
  }

  return normalized;
}

export function useDeviceTiltParallax(enabled: boolean, paused = false) {
  const isFocused = useIsFocused();
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === 'active');
  const tiltX = useSharedValue(0);
  const tiltY = useSharedValue(0);
  const baselineRef = useRef<{ beta: number; gamma: number } | null>(null);
  const smoothedRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    setIsAppActive(AppState.currentState === 'active');
    const subscription = AppState.addEventListener('change', (nextState) => {
      setIsAppActive(nextState === 'active');
    });

    return () => {
      subscription.remove();
    };
  }, [enabled]);

  useEffect(() => {
    const shouldReset = !enabled || !isFocused || !isAppActive;

    if (shouldReset) {
      baselineRef.current = null;
      smoothedRef.current = { x: 0, y: 0 };
      tiltX.value = withTiming(0, { duration: 180 });
      tiltY.value = withTiming(0, { duration: 180 });
    }
  }, [enabled, isAppActive, isFocused, tiltX, tiltY]);

  useEffect(() => {
    const shouldSubscribe = enabled && !paused && isFocused && isAppActive && Platform.OS !== 'web';

    if (!shouldSubscribe) {
      baselineRef.current = null;
      return undefined;
    }

    let active = true;
    let motionSubscription: ReturnType<typeof DeviceMotion.addListener> | undefined;

    DeviceMotion.setUpdateInterval(SENSOR_UPDATE_INTERVAL_MS);

    void DeviceMotion.isAvailableAsync()
      .then((available) => {
        if (!active || !available) {
          return;
        }

        motionSubscription = DeviceMotion.addListener((measurement: DeviceMotionMeasurement) => {
          const beta = measurement.rotation?.beta;
          const gamma = measurement.rotation?.gamma;

          if (!Number.isFinite(beta) || !Number.isFinite(gamma)) {
            return;
          }

          if (!baselineRef.current) {
            baselineRef.current = { beta, gamma };
            return;
          }

          const targetX = clamp(
            normalizeAngleDelta(gamma - baselineRef.current.gamma) / MAX_TILT_RADIANS,
            -1,
            1
          );
          const targetY = clamp(
            normalizeAngleDelta(beta - baselineRef.current.beta) / MAX_TILT_RADIANS,
            -1,
            1
          );
          const nextX = smoothedRef.current.x + (targetX - smoothedRef.current.x) * SMOOTHING_FACTOR;
          const nextY = smoothedRef.current.y + (targetY - smoothedRef.current.y) * SMOOTHING_FACTOR;

          smoothedRef.current = { x: nextX, y: nextY };
          tiltX.value = nextX;
          tiltY.value = nextY;
        });
      })
      .catch(() => {
        // Unsupported or unavailable sensors degrade to the static canvas.
      });

    return () => {
      active = false;
      motionSubscription?.remove();
      baselineRef.current = null;
    };
  }, [enabled, isAppActive, isFocused, paused, tiltX, tiltY]);

  return { tiltX, tiltY };
}
