import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import ActionSheet, { type ActionSheetRef } from 'react-native-actions-sheet';

type BottomSheetModalProps = {
  visible: boolean;
  children: ReactNode;
  onClose?: () => void;
  onAfterClose?: () => void;
  closeOnOverlayPress?: boolean;
  overlayColor?: string;
  overlayOpacity?: number;
  animationDuration?: number;
  sheetStyle?: StyleProp<ViewStyle>;
  keyboardAvoiding?: boolean;
};

/**
 * 通用底部弹层基础组件。
 * 基于 react-native-actions-sheet 做一层兼容封装，保持现有业务组件仍然使用 visible/onClose 风格的 API。
 */
export function BottomSheetModal({
  visible,
  children,
  onClose,
  onAfterClose,
  closeOnOverlayPress = true,
  overlayColor = '#000000',
  overlayOpacity = 0.2,
  animationDuration = 240,
  sheetStyle,
  keyboardAvoiding = false,
}: BottomSheetModalProps) {
  const actionSheetRef = useRef<ActionSheetRef>(null);
  const visibleRef = useRef(visible);
  const closingByPropRef = useRef(false);
  const [shouldRenderChildren, setShouldRenderChildren] = useState(visible);

  /**
   * 记录最新可见状态，避免程序化关闭时重复触发 onClose。
   */
  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  useEffect(() => {
    if (visible) {
      setShouldRenderChildren(true);
    }
  }, [visible]);

  /**
   * 用外部 visible 驱动 ActionSheet 的 show / hide。
   */
  useEffect(() => {
    let firstFrameId: number | undefined;
    let secondFrameId: number | undefined;

    if (visible) {
      closingByPropRef.current = false;
      firstFrameId = requestAnimationFrame(() => {
        secondFrameId = requestAnimationFrame(() => {
          if (!actionSheetRef.current?.isOpen()) {
            actionSheetRef.current?.show();
          }
        });
      });
    } else if (actionSheetRef.current?.isOpen()) {
      closingByPropRef.current = true;
      actionSheetRef.current.hide();
    }

    return () => {
      if (firstFrameId !== undefined) {
        cancelAnimationFrame(firstFrameId);
      }
      if (secondFrameId !== undefined) {
        cancelAnimationFrame(secondFrameId);
      }
    };
  }, [visible]);

  return (
    <ActionSheet
      ref={actionSheetRef}
      animated
      closable={closeOnOverlayPress}
      closeOnPressBack={closeOnOverlayPress}
      closeOnTouchBackdrop={closeOnOverlayPress}
      containerStyle={[
        {
          backgroundColor: '#FFFFFF',
          width: '100%',
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          overflow: 'hidden',
        },
        sheetStyle,
      ]}
      defaultOverlayOpacity={overlayOpacity}
      drawUnderStatusBar={false}
      gestureEnabled={false}
      initialTranslateFactor={1}
      keyboardHandlerEnabled={keyboardAvoiding}
      onClose={() => {
        setShouldRenderChildren(false);
        onAfterClose?.();
        if (closingByPropRef.current) {
          closingByPropRef.current = false;
          return;
        }
        if (visibleRef.current) {
          onClose?.();
        }
      }}
      overlayColor={overlayColor}
      springOffset={Math.max(24, Math.round(animationDuration / 5))}
      statusBarTranslucent
      useBottomSafeAreaPadding={false}>
      {visible || shouldRenderChildren ? children : null}
    </ActionSheet>
  );
}
