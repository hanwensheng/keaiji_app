import { memo, useCallback, useMemo, useRef } from 'react';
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
  const trackRef = useRef<View>(null);
  const labelText = label.includes('前景图') ? '前景图\n透明度' : '背景图\n透明度';

  /**
   * 根据手指在屏幕上的绝对 Y 坐标换算当前透明度，让滑块跟手且不会因为累计偏移失真。
   */
  const updateValueFromPageY = useCallback(
    (pageY: number) => {
      trackRef.current?.measureInWindow((_x, y, _width, height) => {
        const localY = Math.max(0, Math.min(height, pageY - y));
        const nextValue = Math.max(0.1, Math.min(1, 1 - localY / height));
        onChange(nextValue);
      });
    },
    [onChange]
  );

  const sliderGesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(0)
        .runOnJS(true)
        .onBegin((event) => {
          updateValueFromPageY(event.absoluteY);
        })
        .onUpdate((event) => {
          updateValueFromPageY(event.absoluteY);
        }),
    [updateValueFromPageY]
  );

  const knobCenterY = (1 - value) * trackHeight;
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
          lineHeight: scaleSize(14),
          textAlign: 'center',
        }}>
        {labelText}
      </Text>

      <View
        style={{
          flex: 1,
          width: '100%',
          alignItems: 'center',
          justifyContent: 'center',
          paddingVertical: scaleSize(12),
        }}>
        <GestureDetector gesture={sliderGesture}>
          <View
            style={{
              width: touchAreaWidth,
              height: trackHeight,
              position: 'relative',
              justifyContent: 'center',
              alignItems: 'center',
            }}>
            <View
              ref={trackRef}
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
                    height: `${value * 100}%`,
                    borderRadius: 999,
                    backgroundColor: '#222222',
                  }}
                />
              </View>
            </View>

            <View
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
          lineHeight: scaleSize(14),
          fontWeight: '500',
          textAlign: 'center',
        }}>
        {Math.round(value * 100)}%
      </Text>
    </View>
  );
});
