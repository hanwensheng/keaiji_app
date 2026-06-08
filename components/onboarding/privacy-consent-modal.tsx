import { Modal, Pressable, Text, View } from 'react-native';
import { useEffect, useRef, useState } from 'react';

import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { createButtonLabelStyle } from '@/components/ui/button-text';

type PrivacyConsentModalProps = {
  visible: boolean;
  onReject: () => void;
  onAccept: () => void;
  onOpenAgreement?: () => void;
  onOpenPrivacy?: () => void;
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
  const [accepting, setAccepting] = useState(false);
  const previousVisibleRef = useRef(visible);
  const { scaleSize } = useDesignScale();
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(20),
  });
  const sheetHeight = scaleSize(508);

  useEffect(() => {
    if (visible && !previousVisibleRef.current) {
      setAccepting(false);
    }
    previousVisibleRef.current = visible;
  }, [visible]);

  if (!visible || accepting) {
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
            borderTopLeftRadius: scaleSize(28),
            borderTopRightRadius: scaleSize(28),
            minHeight: sheetHeight,
            paddingTop: scaleSize(40),
            paddingBottom: bottomPadding,
            paddingHorizontal: scaleSize(20),
          }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(20),
              lineHeight: scaleSize(20),
              fontStyle: 'normal',
              fontWeight: '500',
              textAlign: 'center',
              includeFontPadding: false,
            }}>
            壳爱记用户服务协议及隐私政策提示
          </Text>

          <Text
            style={{
              marginTop: scaleSize(20),
              color: '#222222',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(24),
              fontStyle: 'normal',
              fontWeight: '400',
              includeFontPadding: false,
            }}>
            感谢你对壳爱记的信任！{'\n'}
            依据监管要求特向你说明如下：{'\n'}
            1、为向你提供DIY相关基本功能，我们会收集、使用必要的信息；{'\n'}
            2、为保障你的账号与使用安全，你需要授权我们获取你的设备权限，你有权拒绝或取消授权，取消后将不影响你使用我们提供的其他服务；{'\n'}
            3、为了正常识别手机设备，运营商网络，保证账号安全，我们需要获取手机/电话权限；
          </Text>

          <Text
            style={{
              marginTop: scaleSize(20),
              color: '#999999',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(24),
              fontStyle: 'normal',
              fontWeight: '400',
              includeFontPadding: false,
            }}>
            阅读完成版
            <Text style={{ color: '#222222' }} onPress={onOpenAgreement}>
              《服务协议》
            </Text>
            和
            <Text style={{ color: '#222222' }} onPress={onOpenPrivacy}>
              《隐私政策》
            </Text>
            {' '}了解全部条款内容
          </Text>

          <View style={{ flex: 1 }} />

          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              gap: scaleSize(15),
            }}>
            <Pressable
              onPress={onReject}
              style={{
                flex: 1,
                height: scaleSize(50),
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: scaleSize(999),
                borderWidth: 1,
                borderColor: '#ABABAB',
                backgroundColor: '#FFFFFF',
              }}>
              <Text
                style={createButtonLabelStyle({
                  color: '#222222',
                  fontSize: scaleSize(14),
                  fontWeight: '400',
                })}>
                不同意
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setAccepting(true);
                onAccept();
              }}
              style={{
                flex: 1,
                height: scaleSize(50),
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: scaleSize(999),
                backgroundColor: '#222222',
              }}>
              <Text
                style={createButtonLabelStyle({
                  color: '#FFFFFF',
                  fontSize: scaleSize(14),
                  fontWeight: '500',
                })}>
                同意
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
