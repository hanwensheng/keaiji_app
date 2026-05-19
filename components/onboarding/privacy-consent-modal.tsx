import { Modal, Pressable, Text, View } from 'react-native';

import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';

type PrivacyConsentModalProps = {
  visible: boolean;
  onReject: () => void;
  onAccept: () => void;
  onOpenAgreement: () => void;
  onOpenPrivacy: () => void;
};

/**
 * 首次启动时展示的隐私协议确认 sheet。
 * 样式按最新 Figma「0.1 首次启动app」导出稿还原。
 */
export function PrivacyConsentModal({
  visible,
  onReject,
  onAccept,
  onOpenAgreement,
  onOpenPrivacy,
}: PrivacyConsentModalProps) {
  const { scaleSize } = useDesignScale();
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    extra: scaleSize(20),
  });

  if (!visible) {
    return null;
  }

  return (
    <Modal
      animationType="fade"
      hardwareAccelerated
      onRequestClose={onReject}
      presentationStyle="overFullScreen"
      statusBarTranslucent
      transparent
      visible={visible}>
      <View
        style={{
          flex: 1,
          justifyContent: 'flex-end',
          backgroundColor: 'rgba(0, 0, 0, 0.22)',
        }}>
        <View
          style={{
            backgroundColor: '#FFFFFF',
            borderTopLeftRadius: scaleSize(32),
            borderTopRightRadius: scaleSize(32),
            paddingTop: scaleSize(24),
            paddingBottom: bottomPadding,
            paddingHorizontal: scaleSize(20),
          }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(18),
              lineHeight: scaleSize(25),
              fontWeight: '700',
            }}>
            壳爱记用户服务协议及隐私政策提示
          </Text>

          <Text
            style={{
              marginTop: scaleSize(18),
              color: '#222222',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(22),
            }}>
            感谢你对壳爱记的信任！{'\n'}
            依据监管要求特向你说明如下：{'\n'}
            1、为向你提供DIY相关基本功能，我们会收集、使用必要的信息；{'\n'}
            2、为保障你的账号与使用安全，你需要授权我们获取你的设备权限，你有权拒绝或取消授权，取消后将不影响你使用我们提供的其他服务；{'\n'}
            3、为了正常识别手机设备、运营商网络，保证账号安全，我们需要获取手机/电话权限；
          </Text>

          <Text
            style={{
              marginTop: scaleSize(18),
              color: '#8A8A8A',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(22),
            }}>
            阅读完整版
            <Text
              style={{ color: '#1206F3' }}
              onPress={onOpenAgreement}>
              《服务协议》
            </Text>
            和
            <Text
              style={{ color: '#1307FF' }}
              onPress={onOpenPrivacy}>
              《隐私政策》
            </Text>
            了解全部条款内容
          </Text>

          <View
            style={{
              marginTop: scaleSize(28),
              flexDirection: 'row',
              justifyContent: 'space-between',
              gap: scaleSize(14),
            }}>
            <Pressable
              onPress={onReject}
              style={{
                flex: 1,
                height: scaleSize(48),
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: scaleSize(999),
                borderWidth: 1,
                borderColor: '#222222',
                backgroundColor: '#FFFFFF',
              }}>
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(16),
                  fontWeight: '600',
                }}>
                不同意
              </Text>
            </Pressable>

            <Pressable
              onPress={onAccept}
              style={{
                flex: 1,
                height: scaleSize(48),
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: scaleSize(999),
                backgroundColor: '#222222',
              }}>
              <Text
                style={{
                  color: '#FFFFFF',
                  fontSize: scaleSize(16),
                  fontWeight: '600',
                }}>
                同意
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
