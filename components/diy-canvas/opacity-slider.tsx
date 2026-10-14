import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { useDesignScale } from '@/hooks/use-design-scale';

type DiyEditorOpacitySliderProps = {
  /** 当前透明度值，范围 0-1。 */
  value: number;
  /** 滑条文案。 */
  label: string;
  /** 变更时触发。 */
  onChange: (value: number) => void;
};

/**
 * 画布左侧的竖向透明度控制条。
 */
export const DiyEditorOpacitySlider = memo(function DiyEditorOpacitySlider({
  value,
  label,
  onChange,
}: DiyEditorOpacitySliderProps) {
  const { scaleSize } = useDesignScale();
  const panelHeight = scaleSize(272);
  const trackHeight = scaleSize(172);
  const trackWidth = scaleSize(4);
  const knobSize = scaleSize(10);
  const touchAreaWidth = scaleSize(28);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [displayValue, setDisplayValue] = useState(value);
  const draggingRef = useRef(false);
  const pendingValueRef = useRef<number | undefined>(undefined);
  const frameRef = useRef<number | undefined>(undefined);
  useEffect(() => { if (!draggingRef.current) setDisplayValue(value); }, [value]);
  useEffect(() => () => {
    if (frameRef.current !== undefined) cancelAnimationFrame(frameRef.current);
  }, []);
  const labelText = label.includes('前景图') ? '前景图\n透明度' : '背景图\n透明度';

  // 手势 y 相对固定触摸区，不在每次移动时异步 measureInWindow。
  // 每帧只提交最新值；结束时同步补交终点，避免旧测量结果倒序回写。
  const flushValue = useCallback(() => {
    if (frameRef.current !== undefined) cancelAnimationFrame(frameRef.current);
    frameRef.current = undefined;
    const next = pendingValueRef.current;
    pendingValueRef.current = undefined;
    if (next !== undefined) {
      setDisplayValue(next);
      onChangeRef.current(next);
    }
  }, []);
  const updateValue = useCallback((y: number) => {
    pendingValueRef.current = Math.max(0.1, Math.min(1, 1 - y / trackHeight));
    if (frameRef.current === undefined) frameRef.current = requestAnimationFrame(flushValue);
  }, [flushValue, trackHeight]);
  const sliderGesture = useMemo(() => Gesture.Pan()
    .minDistance(0)
    .runOnJS(true)
    .onBegin((event) => { draggingRef.current = true; updateValue(event.y); })
    .onUpdate((event) => updateValue(event.y))
    .onFinalize(() => { flushValue(); draggingRef.current = false; }),
  [flushValue, updateValue]);

  const knobCenterY = (1 - displayValue) * trackHeight;
  const knobTop = Math.max(0, Math.min(trackHeight - knobSize, knobCenterY - knobSize / 2));

  return (
    <View
      style={{
        width: scaleSize(56),
        height: panelHeight,
        alignItems: 'center',
        justifyContent: 'space-between',
      }}>
      <Text
        style={{
          color: '#222222',
          fontSize: scaleSize(10),
          textAlign: 'center',
        }}>
        {labelText}
      </Text>

      <View
        pointerEvents="box-none"
        style={{
          flex: 1,
          width: '100%',
          alignItems: 'center',
          justifyContent: 'center',
          paddingVertical: scaleSize(12),
        }}>
        <GestureDetector gesture={sliderGesture}>
          <View
            collapsable={false}
            style={{
              width: touchAreaWidth,
              height: trackHeight,
              position: 'relative',
              justifyContent: 'center',
              alignItems: 'center',
            }}>
            <View
              style={{
                width: touchAreaWidth,
                height: trackHeight,
                justifyContent: 'center',
                alignItems: 'center',
              }}>
              <View
                style={{
                  width: trackWidth,
                  height: trackHeight,
                  borderRadius: 999,
                  backgroundColor: '#E5E5E5',
                }}>
                <View
                  style={{
                    position: 'absolute',
                    bottom: 0,
                    left: 0,
                    right: 0,
                    height: `${displayValue * 100}%`,
                    borderRadius: 999,
                    backgroundColor: '#222222',
                  }}
                />
              </View>
            </View>

            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: knobTop,
                left: (touchAreaWidth - knobSize) / 2,
                width: knobSize,
                height: knobSize,
                borderRadius: knobSize / 2,
                borderWidth: 1,
                borderColor: '#222222',
                backgroundColor: '#FFFFFF',
              }}
            />
          </View>
        </GestureDetector>
      </View>

      <Text
        style={{
          color: '#222222',
          fontSize: scaleSize(12),
          fontWeight: '500',
          textAlign: 'center',
        }}>
        {Math.round(displayValue * 100)}%
      </Text>
    </View>
  );
});
