import { useEffect, useRef } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';

type DiyEditorSubmitConfirmModalProps = {
  visible: boolean;
  submitting?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  onAfterClose?: () => void;
};

function DiyEditorSheetCloseIcon({ size, color = '#999999' }: { size: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path d="M4 4L12 12M12 4L4 12" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * 提交制作前的确认半屏弹层。
 */
export function DiyEditorSubmitConfirmModal({
  visible,
  submitting = false,
  onCancel,
  onConfirm,
  onAfterClose,
}: DiyEditorSubmitConfirmModalProps) {
  const { scaleSize } = useDesignScale();
  const sheetHeight = scaleSize(264);
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(20),
  });
  const previousVisibleRef = useRef(visible);

  useEffect(() => {
    if (Platform.OS === 'web' && previousVisibleRef.current && !visible) {
      onAfterClose?.();
    }
    previousVisibleRef.current = visible;
  }, [onAfterClose, visible]);

  if (Platform.OS === 'web') {
    if (!visible) {
      return null;
    }

    return (
      <div
        onClick={submitting ? undefined : onCancel}
        style={{
          position: 'fixed',
          inset: 0,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
          background: 'rgba(0, 0, 0, 0.35)',
          zIndex: 10000,
        }}>
        <div
          onClick={(event) => {
            event.stopPropagation();
          }}
          style={{
            width: '100%',
            maxWidth: '480px',
            minHeight: `${sheetHeight}px`,
            paddingTop: `${scaleSize(40)}px`,
            paddingRight: `${scaleSize(20)}px`,
            paddingBottom: `${bottomPadding}px`,
            paddingLeft: `${scaleSize(20)}px`,
            boxSizing: 'border-box',
            position: 'relative',
            background: '#FFFFFF',
            borderTopLeftRadius: `${scaleSize(24)}px`,
            borderTopRightRadius: `${scaleSize(24)}px`,
          }}>
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            style={{
              position: 'absolute',
              top: `${scaleSize(10)}px`,
              right: `${scaleSize(6)}px`,
              width: `${scaleSize(44)}px`,
              height: `${scaleSize(44)}px`,
              border: 'none',
              background: 'transparent',
              color: '#999999',
              fontSize: `${scaleSize(16)}px`,
              cursor: submitting ? 'default' : 'pointer',
              opacity: submitting ? 0.45 : 1,
              padding: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 2,
            }}>
            ×
          </button>

          <div
            style={{
              margin: `0 ${scaleSize(20)}px`,
              color: '#222222',
              fontSize: `${scaleSize(20)}px`,
              fontWeight: 500,
              textAlign: 'center',
            }}>
            提交确认
          </div>

          <div
            style={{
              marginTop: `${scaleSize(28)}px`,
              marginRight: `${scaleSize(20)}px`,
              marginLeft: `${scaleSize(20)}px`,
              color: '#222222',
              fontSize: `${scaleSize(16)}px`,
              fontWeight: 400,
              textAlign: 'center',
            }}>
            您确定完成了手机壳设计吗？
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: `${scaleSize(15)}px`,
              marginTop: `${scaleSize(62)}px`,
            }}>
            <div
              style={{
                display: 'flex',
                gap: `${scaleSize(15)}px`,
              }}>
              <button
                type="button"
                disabled={submitting}
                onClick={onCancel}
                style={{
                  width: `${scaleSize(160)}px`,
                  height: `${scaleSize(50)}px`,
                  borderRadius: `${scaleSize(25)}px`,
                  border: '1px solid #222222',
                  background: '#FFFFFF',
                  color: '#222222',
                  fontSize: `${scaleSize(14)}px`,
                  fontWeight: 500,
                  cursor: submitting ? 'default' : 'pointer',
                  opacity: submitting ? 0.7 : 1,
                }}>
                继续编辑
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={onConfirm}
                style={{
                  width: `${scaleSize(160)}px`,
                  height: `${scaleSize(50)}px`,
                  borderRadius: `${scaleSize(25)}px`,
                  border: 'none',
                  background: '#222222',
                  color: '#FFFFFF',
                  fontSize: `${scaleSize(14)}px`,
                  fontWeight: 500,
                  cursor: submitting ? 'default' : 'pointer',
                  opacity: submitting ? 0.7 : 1,
                }}>
                {submitting ? '完成中...' : '完成'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <BottomSheetModal
      visible={visible}
      onClose={submitting ? undefined : onCancel}
      onAfterClose={onAfterClose}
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
            top: scaleSize(10),
            right: scaleSize(6),
            width: scaleSize(44),
            height: scaleSize(44),
            alignItems: 'center',
            justifyContent: 'center',
            opacity: submitting ? 0.45 : 1,
            zIndex: 2,
          }}>
          <DiyEditorSheetCloseIcon size={scaleSize(16)} />
        </Pressable>

        <Text
          style={{
            marginHorizontal: scaleSize(20),
            color: '#222222',
            fontSize: scaleSize(20),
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
              <Text style={{ color: '#222222', fontSize: scaleSize(14), fontWeight: '500' }}>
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
              <Text style={{ color: '#FFFFFF', fontSize: scaleSize(14), fontWeight: '500' }}>
                {submitting ? '完成中...' : '完成'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </BottomSheetModal>
  );
}
