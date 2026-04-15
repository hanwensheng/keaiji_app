import { Image, Pressable, Text, View } from 'react-native';

import { useDesignScale } from '@/hooks/use-design-scale';

const PHONE_IMAGE_RATIO = 256 / 480;
const DESIGN_PHONE_WIDTH = 232;
const DESIGN_TEXT_TOP = 500;
const DESIGN_BUTTON_TOP = 428;
const DESIGN_PHONE_TOP = 148;
const DESIGN_BUTTON_SIZE = 60;
const DESIGN_PLUS_WIDTH = 26;
const DESIGN_PLUS_THICKNESS = 4;
const DESIGN_LABEL_WIDTH = 100;

type HomeStartPanelProps = {
  onStartPress?: () => void;
};

/**
 * 首页中部的开始创作主面板。
 */
export function HomeStartPanel({ onStartPress }: HomeStartPanelProps) {
  const { height, scale, scaleSize } = useDesignScale();
  const phoneWidth = DESIGN_PHONE_WIDTH * scale;
  const phoneHeight = phoneWidth / PHONE_IMAGE_RATIO;
  const panelMinHeight = Math.max(height - 96, 420);
  const buttonSize = scaleSize(DESIGN_BUTTON_SIZE);
  const plusWidth = scaleSize(DESIGN_PLUS_WIDTH);
  const plusThickness = Math.max(scaleSize(DESIGN_PLUS_THICKNESS), 3);
  const buttonTop = scaleSize(DESIGN_BUTTON_TOP - DESIGN_PHONE_TOP);
  const textTop = scaleSize(DESIGN_TEXT_TOP - DESIGN_PHONE_TOP);
  const labelWidth = scaleSize(DESIGN_LABEL_WIDTH);
  const panelOffsetY = scaleSize(18);

  return (
    <View
      style={{
        minHeight: panelMinHeight,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 4,
        transform: [{ translateY: -panelOffsetY }],
      }}>
      <View
        style={{
          width: phoneWidth,
          height: phoneHeight,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Image
          source={require('@/assets/images/default-phone.png')}
          style={{
            width: phoneWidth,
            height: phoneHeight,
            resizeMode: 'contain',
          }}
        />

        <View
          style={{
            position: 'absolute',
            top: buttonTop,
            alignItems: 'center',
          }}>
          <Pressable
            accessibilityRole="button"
            onPress={onStartPress}
            style={{
              width: buttonSize,
              height: buttonSize,
              borderRadius: buttonSize / 2,
              backgroundColor: '#222222',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0px 1px 3px rgba(0, 0, 0, 0.10)',
            }}>
            <View
              style={{
                width: plusWidth,
                height: plusWidth,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <View
                style={{
                  position: 'absolute',
                  width: plusWidth,
                  height: plusThickness,
                  borderRadius: plusThickness,
                  backgroundColor: '#FFFFFF',
                }}
              />
              <View
                style={{
                  position: 'absolute',
                  width: plusThickness,
                  height: plusWidth,
                  borderRadius: plusThickness,
                  backgroundColor: '#FFFFFF',
                }}
              />
            </View>
          </Pressable>

          <Text
            style={{
              position: 'absolute',
              top: textTop - buttonTop,
              left: '50%',
              width: labelWidth,
              color: '#222222',
              fontSize: scaleSize(16),
              lineHeight: scaleSize(16),
              fontWeight: '500',
              textAlign: 'center',
              transform: [{ translateX: -labelWidth / 2 }],
            }}>
            马上开始
          </Text>
        </View>
      </View>
    </View>
  );
}
