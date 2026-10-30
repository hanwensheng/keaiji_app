import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Text, View } from 'react-native';

import { DIY_IMAGE_MIN_SCALE, DIY_IMAGE_MAX_SCALE } from '@/features/diy/document/constants';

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
const RULER_TICK_COUNT = 401;
export const DIY_EDITOR_MIN_SCALE = DIY_IMAGE_MIN_SCALE;
export const DIY_EDITOR_MAX_SCALE = DIY_IMAGE_MAX_SCALE;
const ROTATION_DEGREES_PER_TICK = 3;
const SCALE_PIXELS_PER_TENTH = 5;
const SCALE_VALUE_PER_TICK = 0.1;
const ROTATION_ZERO_SNAP_DISTANCE = 0.75;

function normalizeRotation(value: number) {
  if (!Number.isFinite(value)) return 0;
  const normalizedValue = ((value % 360) + 360) % 360;
  return normalizedValue <= ROTATION_ZERO_SNAP_DISTANCE ||
    normalizedValue >= 360 - ROTATION_ZERO_SNAP_DISTANCE
    ? 0
    : normalizedValue;
}

function normalizeScale(value: number) {
  return Math.max(DIY_EDITOR_MIN_SCALE, Math.min(DIY_EDITOR_MAX_SCALE, value));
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
  const startDxRef = useRef(0);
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
    : normalizeScale(currentValue);
  const rulerCenter = rulerWidth / 2;
  const scalePixelsPerTenth = Math.max(scaleSize(SCALE_PIXELS_PER_TENTH), 1);
  const rotationPixelsPerDegree = scalePixelsPerTenth / ROTATION_DEGREES_PER_TICK;
  // 缩放每小格固定 0.1×，每五格为一根长刻线；旋转每小格 3°、每五格为一根长刻线。
  const tickGap = scalePixelsPerTenth;
  const valueOffset = mode === 'rotate'
    ? -displayValue * rotationPixelsPerDegree
    : -(displayValue - 1) / SCALE_VALUE_PER_TICK * scalePixelsPerTenth;
  // 旋转可以跨越 360° 连续拖动；缩放刻度随倍率滚动，让当前 0.1×刻度始终对准中线。
  const stripOffset = mode === 'rotate'
    ? valueOffset % (tickGap * 5)
    : -valueOffset;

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

  const tickMarks = useMemo(
    () => Array.from({ length: RULER_TICK_COUNT }, (_, index) => {
      const tick = index - Math.floor(RULER_TICK_COUNT / 2);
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
    }),
    [scaleSize, tickGap]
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
          startDxRef.current = 0;
          setInteractiveValue(startValueRef.current);
          callbacksRef.current.onBegin?.();
        },
        onPanResponderMove: (_event, gestureState) => {
          const dx = gestureState.dx - startDxRef.current;
          const raw = mode === 'rotate'
            ? startValueRef.current - dx / rotationPixelsPerDegree
            : startValueRef.current + dx / scalePixelsPerTenth * SCALE_VALUE_PER_TICK;
          // 缩放保持连续值，避免按 0.1×吸附造成拖动跳格；刻线本身仍按 0.1×等距绘制。
          const nextValue = mode === 'rotate' ? normalizeRotation(raw) : normalizeScale(raw);
          // 到达上下限后重设拖动起点，回拖立即响应，消除边界空拖。
          if (mode === 'scale' && nextValue !== raw) {
            startValueRef.current = nextValue;
            startDxRef.current = gestureState.dx;
          }
          latestValueRef.current = nextValue;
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
    [disabled, mode, rotationPixelsPerDegree, scalePixelsPerTenth]
  );

  return (
    <View
      {...panResponder.panHandlers}
      collapsable={false}
      accessibilityRole="adjustable"
      accessibilityLabel={mode === 'rotate' ? '旋转刻度尺' : '缩放刻度尺'}
      accessibilityValue={{ text: displayValue.toFixed(1) + (mode === 'rotate' ? '°' : '×') }}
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
            {tickMarks}
            {mode === 'scale' ? (
              <View
                style={{
                  position: 'absolute',
                  left: ((RULER_TICK_COUNT - 1) * tickGap) / 2 - scaleSize(1.3),
                  top: scaleSize(20),
                  width: scaleSize(3),
                  height: scaleSize(3),
                  borderRadius: scaleSize(1.5),
                  backgroundColor: '#1C1C1E',
                }}
              />
            ) : null}
          </View>

          {mode === 'rotate' ? (
            <View
              style={{
                position: 'absolute',
                left: rulerCenter - (displayValue > 180 ? displayValue - 360 : displayValue) * rotationPixelsPerDegree - scaleSize(1.3),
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
          {displayValue.toFixed(1)}{mode === 'rotate' ? '°' : '×'}
        </Text>
    </View>
  );
});
