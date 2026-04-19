import { Image, Modal, Pressable, Text, View } from 'react-native';

import { useDesignScale } from '@/hooks/use-design-scale';

const GIFT_HERO_IMAGE = require('@/assets/images/welcome-gift-hero.png');

type WelcomeGiftModalProps = {
  visible: boolean;
  onDismiss: () => void;
  onUse: () => void;
};

/**
 * 首次启动时展示的新人礼包弹窗。
 * 样式参考 Figma 导出稿，突出礼包图与优惠券信息。
 */
export function WelcomeGiftModal({
  visible,
  onDismiss,
  onUse,
}: WelcomeGiftModalProps) {
  const { scaleSize } = useDesignScale();

  return (
    <Modal
      animationType="fade"
      hardwareAccelerated
      onRequestClose={onDismiss}
      presentationStyle="overFullScreen"
      statusBarTranslucent
      transparent
      visible={visible}>
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'rgba(0, 0, 0, 0.60)',
          paddingHorizontal: scaleSize(25),
        }}>
        <View
          style={{
            width: scaleSize(320),
            minHeight: scaleSize(301),
            transform: [{ translateY: -scaleSize(18) }],
          }}>
          <Image
            source={GIFT_HERO_IMAGE}
            style={{
              position: 'absolute',
              top: -scaleSize(120),
              left: '50%',
              width: scaleSize(262),
              height: scaleSize(183),
              marginLeft: -scaleSize(131),
              zIndex: 2,
            }}
            resizeMode="contain"
          />

          <View
            style={{
              minHeight: scaleSize(301),
              borderRadius: scaleSize(6),
              backgroundColor: '#FFFFFF',
              paddingTop: scaleSize(94),
              paddingBottom: scaleSize(24),
              alignItems: 'center',
            }}>
            <View
              style={{
                width: scaleSize(349),
                minHeight: scaleSize(103),
                marginLeft: -scaleSize(1),
                borderRadius: scaleSize(6),
                borderWidth: 1,
                borderColor: '#FDDFDF',
                backgroundColor: '#FFF6F7',
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: scaleSize(18),
                paddingVertical: scaleSize(16),
              }}>
              <View style={{ width: scaleSize(92), alignItems: 'flex-start' }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
                  <Text
                    style={{
                      color: '#FF0000',
                      fontSize: scaleSize(20),
                      lineHeight: scaleSize(26),
                      fontWeight: '700',
                    }}>
                    ¥
                  </Text>
                  <Text
                    style={{
                      color: '#FF0000',
                      fontSize: scaleSize(40),
                      lineHeight: scaleSize(42),
                      fontWeight: '700',
                    }}>
                    50
                  </Text>
                </View>

                <View
                  style={{
                    marginTop: scaleSize(6),
                    borderRadius: scaleSize(999),
                    borderWidth: 1,
                    borderColor: '#FF5C68',
                    paddingHorizontal: scaleSize(8),
                    paddingVertical: scaleSize(2),
                  }}>
                  <Text
                    style={{
                      color: '#FF5C68',
                      fontSize: scaleSize(11),
                      lineHeight: scaleSize(14),
                    }}>
                    新人券
                  </Text>
                </View>
              </View>

              <View
                style={{
                  width: 1,
                  alignSelf: 'stretch',
                  marginHorizontal: scaleSize(16),
                  backgroundColor: '#FFC3CA',
                }}
              />

              <View style={{ flex: 1, alignItems: 'flex-start' }}>
                <Text
                  style={{
                    color: '#222222',
                    fontSize: scaleSize(18),
                    lineHeight: scaleSize(24),
                    fontWeight: '700',
                  }}>
                  恭喜获得新人礼包
                </Text>
                <Text
                  style={{
                    marginTop: scaleSize(6),
                    color: '#666666',
                    fontSize: scaleSize(13),
                    lineHeight: scaleSize(18),
                  }}>
                  无使用门槛
                </Text>
                <Text
                  style={{
                    marginTop: scaleSize(10),
                    color: '#FF0000',
                    fontSize: scaleSize(14),
                    lineHeight: scaleSize(18),
                    fontWeight: '600',
                  }}>
                  23:59:59 后过期
                </Text>
              </View>

              <Pressable
                onPress={onUse}
                style={{
                  width: scaleSize(60),
                  height: scaleSize(29),
                  marginLeft: scaleSize(12),
                  borderRadius: scaleSize(4),
                  backgroundColor: '#FF0000',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Text
                  style={{
                    color: '#FFFFFF',
                    fontSize: scaleSize(13),
                    fontWeight: '600',
                  }}>
                  使用
                </Text>
              </Pressable>
            </View>

            <Pressable
              onPress={onUse}
              style={{
                width: scaleSize(148),
                height: scaleSize(34),
                marginTop: scaleSize(35),
                borderRadius: scaleSize(4),
                borderWidth: 1,
                borderColor: '#E3E3E3',
                backgroundColor: '#222222',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text
                style={{
                  color: '#FFFFFF',
                  fontSize: scaleSize(12),
                  fontWeight: '600',
                }}>
                立即使用
              </Text>
            </Pressable>

            <Pressable
              onPress={onDismiss}
              style={{
                marginTop: scaleSize(8),
                paddingVertical: scaleSize(6),
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text
                style={{
                  color: '#595959',
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(17),
                }}>
                随便看看
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
