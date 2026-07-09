import { Pressable, Text, View } from 'react-native';

import { useDesignScale } from '@/hooks/use-design-scale';
import { createButtonLabelStyle } from '@/components/ui/button-text';

import { StandardBottomSheet } from './standard-bottom-sheet';

type ConfirmActionSheetProps = {
  /** 是否显示确认半屏弹层。 */
  visible: boolean;
  /** 主标题。 */
  title: string;
  /** 说明文案。 */
  description: string;
  /** 左侧取消按钮文案。 */
  cancelLabel: string;
  /** 右侧确认按钮文案。 */
  confirmLabel: string;
  /** 点击取消时触发。 */
  onCancel: () => void;
  /** 点击确认时触发。 */
  onConfirm: () => void;
  /** 是否处于提交中。 */
  loading?: boolean;
  /** 加载态按钮文案。 */
  loadingLabel?: string;
  /** 是否允许点击遮罩关闭。 */
  dismissible?: boolean;
  /** 是否展示右上角关闭入口。 */
  showCloseIcon?: boolean;
};

/**
 * 通用的半屏确认弹层。
 * 用于统一承接删除、切换型号、提交制作等二次确认交互。
 */
export function ConfirmActionSheet({
  visible,
  title,
  description,
  cancelLabel,
  confirmLabel,
  onCancel,
  onConfirm,
  loading = false,
  loadingLabel,
  dismissible = true,
  showCloseIcon = true,
}: ConfirmActionSheetProps) {
  const { scaleSize } = useDesignScale();
  const confirmText = loading ? loadingLabel ?? confirmLabel : confirmLabel;
  const handleClose = dismissible && !loading ? onCancel : () => undefined;

  return (
    <StandardBottomSheet
      visible={visible}
      onClose={handleClose}
      title={title}
      description={description}
      contentAlign="center"
      closeOnOverlayPress={dismissible && !loading}
      bottomPadding={scaleSize(20)}
      showCloseIcon={showCloseIcon && !loading}>
      <View
        style={{
          width: '100%',
          alignItems: 'center',
        }}>
        <View
          style={{
            width: '100%',
            flexDirection: 'row',
            gap: scaleSize(15),
          }}>
          <Pressable
            disabled={loading}
            onPress={onCancel}
            style={{
              flex: 1,
              height: scaleSize(50),
              borderRadius: 999,
              borderWidth: 1,
              borderColor: '#15171E',
              backgroundColor: '#FFFFFF',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: loading ? 0.7 : 1,
            }}>
            <Text
              style={createButtonLabelStyle({
                color: '#15171E',
                fontSize: scaleSize(14),
                fontWeight: '500',
              })}>
              {cancelLabel}
            </Text>
          </Pressable>

          <Pressable
            disabled={loading}
            onPress={onConfirm}
            style={{
              flex: 1,
              height: scaleSize(50),
              borderRadius: 999,
              backgroundColor: '#15171E',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: loading ? 0.7 : 1,
            }}>
            <Text
              style={createButtonLabelStyle({
                color: '#FFFFFF',
                fontSize: scaleSize(14),
                fontWeight: '500',
              })}>
              {confirmText}
            </Text>
          </Pressable>
        </View>
      </View>
    </StandardBottomSheet>
  );
}
