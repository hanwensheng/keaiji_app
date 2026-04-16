import { useCallback, useMemo, useRef } from 'react';
import { PanResponder, Text, View } from 'react-native';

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
export function DiyEditorOpacitySlider({
  value,
  label,
  onChange,
}: DiyEditorOpacitySliderProps) {
  const { scaleSize } = useDesignScale();
  const trackHeight = scaleSize(220);
  const trackWidth = scaleSize(4);
  const knobSize = scaleSize(10);
  const touchAreaWidth = scaleSize(28);
  const trackRef = useRef<View>(null);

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

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => {
          updateValueFromPageY(event.nativeEvent.pageY);
        },
        onPanResponderMove: (event) => {
          updateValueFromPageY(event.nativeEvent.pageY);
        },
      }),
    [updateValueFromPageY]
  );

  const knobCenterY = (1 - value) * trackHeight;
  const knobTop = Math.max(0, Math.min(trackHeight - knobSize, knobCenterY - knobSize / 2));
  const percentTop = Math.max(0, Math.min(trackHeight - scaleSize(10), knobCenterY - scaleSize(5)));

  return (
    <View
      style={{
        width: scaleSize(46),
        alignItems: 'flex-start',
      }}>
      <Text
        style={{
          color: '#222222',
          fontSize: scaleSize(10),
          lineHeight: scaleSize(14),
        }}>
        {label.includes('前景图') ? '前景图\n透明度' : '背景图\n透明度'}
      </Text>

      <View
        {...panResponder.panHandlers}
        style={{
          marginTop: scaleSize(18),
          width: scaleSize(46),
          height: trackHeight,
          alignItems: 'flex-start',
        }}>
        <View
          ref={trackRef}
          style={{
            marginLeft: scaleSize(3),
            width: touchAreaWidth,
            height: trackHeight,
            justifyContent: 'center',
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
            left: scaleSize(0),
            width: knobSize,
            height: knobSize,
            borderRadius: knobSize / 2,
            borderWidth: 1,
            borderColor: '#222222',
            backgroundColor: '#FFFFFF',
          }}
        />

        <Text
          style={{
            position: 'absolute',
            left: scaleSize(18),
            top: percentTop,
            color: '#222222',
            fontSize: scaleSize(10),
            lineHeight: scaleSize(10),
          }}>
          {Math.round(value * 100)}%
        </Text>
      </View>
    </View>
  );
}
