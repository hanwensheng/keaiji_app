import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Text, View } from 'react-native';

import { useDesignScale } from '@/hooks/use-design-scale';

export type DiyEditorRulerMode = 'scale' | 'rotate';

type DiyEditorRulerProps = {
  mode: DiyEditorRulerMode;
  value: number;
  disabled?: boolean;
  onBegin?: () => void;
  onChange?: (value: number) => void;
  onEnd?: () => void;
};

const RULER_WIDTH = 375;
const RULER_CENTER = RULER_WIDTH / 2;
const RULER_TICK_GAP = 5;
const RULER_TICK_COUNT = 201;
export const DIY_EDITOR_MIN_SCALE = 0.3;
export const DIY_EDITOR_MAX_SCALE = 3;
const DIY_EDITOR_SCALE_ZERO_SNAP_DISTANCE = 0.0125;

function normalizeRotation(value: number) {
  return ((value + 180) % 360 + 360) % 360 - 180;
}

function normalizeScale(value: number) {
  const boundedValue = Math.max(DIY_EDITOR_MIN_SCALE, Math.min(DIY_EDITOR_MAX_SCALE, value));
  return Math.abs(boundedValue - 1) <= DIY_EDITOR_SCALE_ZERO_SNAP_DISTANCE ? 1 : boundedValue;
}

export const DiyEditorRuler = memo(function DiyEditorRuler({
  mode,
  value,
  disabled = false,
  onBegin,
  onChange,
  onEnd,
}: DiyEditorRulerProps) {
  const { scaleSize } = useDesignScale();
  const startValueRef = useRef(value);
  const latestValueRef = useRef(value);
  const draggingRef = useRef(false);
  const callbacksRef = useRef({ onBegin, onChange, onEnd });
  const [interactiveValue, setInteractiveValue] = useState(value);
  const currentValue = draggingRef.current ? interactiveValue : value;
  const displayValue = mode === 'rotate' ? currentValue : (normalizeScale(currentValue) - 1) * 100;
  const pixelsPerUnit = mode === 'rotate' ? 3.125 : 1.25;
  const stripOffset = mode === 'rotate'
    ? -(((displayValue * pixelsPerUnit) % (RULER_TICK_GAP * 5)) + RULER_TICK_GAP * 5) % (RULER_TICK_GAP * 5)
    : -displayValue * pixelsPerUnit;

  useEffect(() => {
    callbacksRef.current = { onBegin, onChange, onEnd };
  }, [onBegin, onChange, onEnd]);

  useEffect(() => {
    latestValueRef.current = value;
    if (!draggingRef.current) {
      setInteractiveValue(value);
    }
  }, [value]);

  useEffect(() => {
    draggingRef.current = false;
    setInteractiveValue(latestValueRef.current);
  }, [mode]);

  const ticks = useMemo(
    () => Array.from({ length: RULER_TICK_COUNT }, (_, index) => index - Math.floor(RULER_TICK_COUNT / 2)),
    []
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled,
        onMoveShouldSetPanResponder: () => !disabled,
        onStartShouldSetPanResponderCapture: () => !disabled,
        onMoveShouldSetPanResponderCapture: () => !disabled,
        onPanResponderGrant: () => {
          draggingRef.current = true;
          startValueRef.current = latestValueRef.current;
          setInteractiveValue(startValueRef.current);
          callbacksRef.current.onBegin?.();
        },
        onPanResponderMove: (_event, gestureState) => {
          const nextValue =
            mode === 'rotate'
              ? normalizeRotation(startValueRef.current - gestureState.dx / 1.5)
              : normalizeScale(startValueRef.current - gestureState.dx / 90);
          setInteractiveValue(nextValue);
          callbacksRef.current.onChange?.(nextValue);
        },
        onPanResponderRelease: () => {
          draggingRef.current = false;
          callbacksRef.current.onEnd?.();
        },
        onPanResponderTerminate: () => {
          draggingRef.current = false;
          callbacksRef.current.onEnd?.();
        },
        onPanResponderTerminationRequest: () => false,
      }),
    [disabled, mode]
  );

  return (
    <View
      {...panResponder.panHandlers}
      collapsable={false}
      accessibilityRole="adjustable"
      accessibilityLabel={mode === 'rotate' ? '旋转刻度尺' : '缩放刻度尺'}
      accessibilityValue={{ text: displayValue.toFixed(1) }}
      style={{ height: scaleSize(37), width: '100%', opacity: disabled ? 0.45 : 1 }}>
        <View
          pointerEvents="none"
          style={{ height: scaleSize(24), width: '100%', overflow: 'hidden' }}>
          <View
            style={{
              position: 'absolute',
              left: scaleSize(RULER_CENTER - (RULER_TICK_COUNT - 1) * RULER_TICK_GAP / 2 + stripOffset),
              top: 0,
              width: scaleSize((RULER_TICK_COUNT - 1) * RULER_TICK_GAP),
              height: scaleSize(16),
            }}>
            {ticks.map((tick) => {
              const major = tick % 5 === 0;
              return (
                <View
                  key={tick}
                  style={{
                    position: 'absolute',
                    left: scaleSize((tick + Math.floor(RULER_TICK_COUNT / 2)) * RULER_TICK_GAP),
                    top: 0,
                    width: scaleSize(major ? 1.5 : 1),
                    height: scaleSize(major ? 18 : 12),
                    borderRadius: scaleSize(major ? 0.75 : 0.5),
                    backgroundColor: major ? 'rgba(28,28,30,0.55)' : 'rgba(28,28,30,0.18)',
                  }}
                />
              );
            })}
          </View>

          {mode === 'rotate' && Math.abs(displayValue) > 0.05 ? (
            <View
              style={{
                position: 'absolute',
                left: scaleSize(RULER_CENTER - 67.5),
                top: scaleSize(20),
                width: scaleSize(3),
                height: scaleSize(3),
                borderRadius: scaleSize(1.5),
                backgroundColor: '#1C1C1E',
              }}
            />
          ) : null}

          <View
            style={{
              position: 'absolute',
              left: scaleSize(RULER_CENTER) - 1,
              top: 0,
              width: scaleSize(2),
              height: scaleSize(24),
              backgroundColor: '#1C1C1E',
            }}
          />
        </View>

        <Text
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: scaleSize(26),
            left: 0,
            right: 0,
            color: '#1C1C1E',
            fontSize: scaleSize(8),
            textAlign: 'center',
          }}>
          {displayValue.toFixed(1)}
        </Text>
    </View>
  );
});
