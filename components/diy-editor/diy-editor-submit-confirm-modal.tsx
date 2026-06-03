import { Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';

type DiyEditorSubmitConfirmModalProps = {
  visible: boolean;
  submitting?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

function DiyEditorSheetCloseIcon({ size, color = '#999999' }: { size: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path d="M4 4L12 12M12 4L4 12" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * 提交设计前的确认半屏弹层。
 */
export function DiyEditorSubmitConfirmModal({
  visible,
  submitting = false,
  onCancel,
  onConfirm,
}: DiyEditorSubmitConfirmModalProps) {
  const { scaleSize } = useDesignScale();
  const sheetHeight = scaleSize(264);
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(20),
  });

  return (
    <BottomSheetModal
      visible={visible}
      onClose={submitting ? undefined : onCancel}
      closeOnOverlayPress={!submitting}
      overlayOpacity={0.35}
      sheetStyle={{
        minHeight: sheetHeight,
        borderTopLeftRadius: scaleSize(24),
        borderTopRightRadius: scaleSize(24),
        paddingBottom: 0,
      }}>
      <View
        style={{
          minHeight: sheetHeight,
          paddingTop: scaleSize(40),
          paddingHorizontal: scaleSize(20),
          paddingBottom: bottomPadding,
        }}>
        <Pressable
          accessibilityRole="button"
          disabled={submitting}
          onPress={onCancel}
          style={{
            position: 'absolute',
            top: scaleSize(24),
            right: scaleSize(20),
            width: scaleSize(16),
            height: scaleSize(16),
            alignItems: 'center',
            justifyContent: 'center',
            opacity: submitting ? 0.45 : 1,
          }}>
          <DiyEditorSheetCloseIcon size={scaleSize(16)} />
        </Pressable>

        <Text
          style={{
            marginHorizontal: scaleSize(20),
            color: '#222222',
            fontSize: scaleSize(20),
            lineHeight: scaleSize(20),
            fontStyle: 'normal',
            fontWeight: '500',
            textAlign: 'center',
            includeFontPadding: false,
          }}>
          提交确认
        </Text>

        <Text
          style={{
            marginTop: scaleSize(28),
            marginHorizontal: scaleSize(20),
            color: '#222222',
            fontSize: scaleSize(16),
            lineHeight: scaleSize(24),
            fontStyle: 'normal',
            fontWeight: '400',
            textAlign: 'center',
            includeFontPadding: false,
          }}>
          您确定完成了手机壳设计吗？
        </Text>

        <View
          style={{
            flex: 1,
            width: '100%',
            justifyContent: 'flex-end',
          }}>
          <View
            style={{
              flexDirection: 'row',
              gap: scaleSize(15),
            }}>
            <Pressable
              disabled={submitting}
              onPress={onCancel}
              style={{
                width: scaleSize(160),
                height: scaleSize(50),
                borderRadius: scaleSize(25),
                borderWidth: 1,
                borderColor: '#222222',
                backgroundColor: '#FFFFFF',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: submitting ? 0.7 : 1,
              }}>
              <Text style={{ color: '#222222', fontSize: scaleSize(14), lineHeight: scaleSize(14), fontWeight: '500' }}>
                继续编辑
              </Text>
            </Pressable>

            <Pressable
              disabled={submitting}
              onPress={onConfirm}
              style={{
                width: scaleSize(160),
                height: scaleSize(50),
                borderRadius: scaleSize(25),
                backgroundColor: '#222222',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: submitting ? 0.7 : 1,
              }}>
              <Text style={{ color: '#FFFFFF', fontSize: scaleSize(14), lineHeight: scaleSize(14), fontWeight: '500' }}>
                {submitting ? '完成中...' : '完成'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </BottomSheetModal>
  );
}
