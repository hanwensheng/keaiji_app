import { Image, Platform, Pressable, Text, View } from 'react-native';

import { useCurrentDeviceModel } from '@/hooks/use-current-device-model';
import { useDesignScale } from '@/hooks/use-design-scale';

const PHONE_IMAGE_RATIO = 256 / 480;
const DESIGN_PHONE_WIDTH = 232;
const DESIGN_BUTTON_TOP = 428;
const DESIGN_PHONE_TOP = 148;
const DESIGN_BUTTON_SIZE = 60;
const DESIGN_PLUS_WIDTH = 26;
const DESIGN_PLUS_THICKNESS = 4;
const DESIGN_LABEL_MARGIN_TOP = 12;

type HomeStartPanelProps = {
  /** 点击开始创作时触发，并回传系统识别到的机型。 */
  onStartPress?: (currentDeviceModel: string | null) => void;
  /** 首页启动门禁未完成时禁用开始按钮。 */
  disabled?: boolean;
};

/**
 * 首页中部的开始创作主面板。
 */
export function HomeStartPanel({ onStartPress, disabled = false }: HomeStartPanelProps) {
  const { height, scale, scaleSize } = useDesignScale();
  const currentDeviceModel = useCurrentDeviceModel();
  const phoneWidth = DESIGN_PHONE_WIDTH * scale;
  const phoneHeight = phoneWidth / PHONE_IMAGE_RATIO;
  const panelMinHeight = Math.max(height - 96, 420);
  const buttonSize = scaleSize(DESIGN_BUTTON_SIZE);
  const plusWidth = scaleSize(DESIGN_PLUS_WIDTH);
  const plusThickness = Math.max(scaleSize(DESIGN_PLUS_THICKNESS), 3);
  const buttonTop = scaleSize(DESIGN_BUTTON_TOP - DESIGN_PHONE_TOP);
  const labelMarginTop = scaleSize(DESIGN_LABEL_MARGIN_TOP);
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
            disabled={disabled}
            onPress={() => onStartPress?.(currentDeviceModel)}
            style={{
              width: buttonSize,
              height: buttonSize,
              borderRadius: buttonSize / 2,
              backgroundColor: '#222222',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: disabled ? 0.72 : 1,
              shadowColor: '#000000',
              shadowOpacity: Platform.OS === 'ios' ? 0.12 : 0.18,
              shadowRadius: scaleSize(6),
              shadowOffset: {
                width: 0,
                height: scaleSize(2),
              },
              elevation: 4,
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
              marginTop: labelMarginTop,
              color: '#222222',
              fontSize: scaleSize(16),
              lineHeight: scaleSize(16),
              fontWeight: '500',
              textAlign: 'center',
            }}>
            开始创作
          </Text>
        </View>
      </View>
    </View>
  );
}
