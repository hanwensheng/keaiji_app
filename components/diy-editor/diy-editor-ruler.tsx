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
const RULER_SIDE_INSET = 38;
const RULER_TICK_GAP = 5;
const RULER_TICK_COUNT = 201;
export const DIY_EDITOR_MIN_SCALE = 0.3;
export const DIY_EDITOR_MAX_SCALE = 3;
const DIY_EDITOR_ROTATION_ZERO_SNAP_DISTANCE = 0.75;
const DIY_EDITOR_SCALE_ZERO_SNAP_DISTANCE = 0.0125;
const ROTATION_PIXELS_PER_DEGREE = 3.125;
const SCALE_PIXELS_PER_PERCENT = 1.25;

function normalizeRotation(value: number) {
  if (!Number.isFinite(value)) {
    return 0;
  }

  const normalizedValue = ((value % 360) + 360) % 360;
  return normalizedValue <= DIY_EDITOR_ROTATION_ZERO_SNAP_DISTANCE ||
    normalizedValue >= 360 - DIY_EDITOR_ROTATION_ZERO_SNAP_DISTANCE
    ? 0
    : normalizedValue;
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
  // The workspace reserves 38pt on both sides. Match that content width on the
  // first render so the zero tick is centered before onLayout runs.
  const [rulerWidth, setRulerWidth] = useState(() =>
    scaleSize(RULER_WIDTH - RULER_SIDE_INSET * 2)
  );
  const currentValue = draggingRef.current ? interactiveValue : value;
  const displayValue = mode === 'rotate'
    ? normalizeRotation(currentValue)
    : (normalizeScale(currentValue) - 1) * 100;
  const rulerCenter = rulerWidth / 2;
  const tickGap = scaleSize(RULER_TICK_GAP);
  const pixelsPerUnit = scaleSize(
    mode === 'rotate' ? ROTATION_PIXELS_PER_DEGREE : SCALE_PIXELS_PER_PERCENT
  );
  const rotationPixelsPerDegree = Math.max(scaleSize(ROTATION_PIXELS_PER_DEGREE), 1);
  const scalePixelsPerScaleUnit = Math.max(scaleSize(SCALE_PIXELS_PER_PERCENT * 100), 1);
  const stripOffset = mode === 'rotate'
    ? -(((displayValue * pixelsPerUnit) % (tickGap * 5)) + tickGap * 5) % (tickGap * 5)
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
              ? normalizeRotation(startValueRef.current - gestureState.dx / rotationPixelsPerDegree)
              : normalizeScale(startValueRef.current - gestureState.dx / scalePixelsPerScaleUnit);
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
    [disabled, mode, rotationPixelsPerDegree, scalePixelsPerScaleUnit]
  );

  return (
    <View
      {...panResponder.panHandlers}
      collapsable={false}
      accessibilityRole="adjustable"
      accessibilityLabel={mode === 'rotate' ? '旋转刻度尺' : '缩放刻度尺'}
      accessibilityValue={{ text: displayValue.toFixed(1) }}
      onLayout={(event) => {
        const nextWidth = event.nativeEvent.layout.width;
        if (nextWidth > 0 && Math.abs(nextWidth - rulerWidth) > 0.5) {
          setRulerWidth(nextWidth);
        }
      }}
      style={{ height: scaleSize(37), width: '100%', opacity: disabled ? 0.45 : 1 }}>
        <View
          pointerEvents="none"
          style={{
            height: scaleSize(24),
            width: '100%',
            overflow: 'hidden',
            backgroundColor: 'transparent',
          }}>
          <View
            style={{
              position: 'absolute',
              left: rulerCenter - ((RULER_TICK_COUNT - 1) * tickGap) / 2 + stripOffset,
              top: 0,
              width: (RULER_TICK_COUNT - 1) * tickGap,
              height: scaleSize(16),
            }}>
            {ticks.map((tick) => {
              const major = tick % 5 === 0;
              const tickWidth = scaleSize(major ? 1.5 : 1);
              return (
                <View
                  key={tick}
                  style={{
                    position: 'absolute',
                    left:
                      (tick + Math.floor(RULER_TICK_COUNT / 2)) * tickGap -
                      tickWidth / 2,
                    top: 0,
                    width: tickWidth,
                    height: scaleSize(major ? 18 : 12),
                    borderRadius: scaleSize(major ? 0.75 : 0.5),
                    backgroundColor: major
                      ? 'rgba(28,28,30,0.55)'
                      : 'rgba(28,28,30,0.18)',
                  }}
                />
              );
            })}
          </View>

          {Math.abs(displayValue) > 0.05 ? (
            <View
              style={{
                position: 'absolute',
                left: rulerCenter - scaleSize(1.5) - displayValue * pixelsPerUnit,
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
              left: rulerCenter - scaleSize(1),
              top: 0,
              width: scaleSize(2),
              height: scaleSize(24),
              borderRadius: scaleSize(1),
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
            fontSize: scaleSize(9),
            fontWeight: '500',
            textAlign: 'center',
          }}>
          {displayValue.toFixed(1)}
        </Text>
    </View>
  );
});
