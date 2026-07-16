import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import ActionSheet, { type ActionSheetRef } from 'react-native-actions-sheet';

const BOTTOM_SHEET_BASE_BOTTOM_PADDING = 0;

type BottomSheetPhase = 'closed' | 'opening' | 'open' | 'closing';

let activeBottomSheetOwner: symbol | null = null;
const pendingBottomSheets = new Map<
  symbol,
  {
    isEligible: () => boolean;
    open: () => void;
  }
>();

function drainBottomSheetQueue(): void {
  if (activeBottomSheetOwner !== null) {
    return;
  }

  for (const [owner, request] of pendingBottomSheets) {
    pendingBottomSheets.delete(owner);
    if (!request.isEligible()) {
      continue;
    }

    activeBottomSheetOwner = owner;
    request.open();
    return;
  }
}

function requestBottomSheet(
  owner: symbol,
  request: {
    isEligible: () => boolean;
    open: () => void;
  }
): void {
  if (activeBottomSheetOwner === owner) {
    return;
  }

  if (activeBottomSheetOwner === null) {
    activeBottomSheetOwner = owner;
    request.open();
    return;
  }

  // Map 以 owner 去重，同一个 Sheet 连点只保留一个待展示请求。
  pendingBottomSheets.set(owner, request);
}

function cancelBottomSheetRequest(owner: symbol): void {
  pendingBottomSheets.delete(owner);
}

function releaseBottomSheet(owner: symbol): void {
  cancelBottomSheetRequest(owner);
  if (activeBottomSheetOwner === owner) {
    activeBottomSheetOwner = null;
    queueMicrotask(drainBottomSheetQueue);
  }
}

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
  const ownerRef = useRef(Symbol('bottom-sheet-modal'));
  const mountedRef = useRef(false);
  const visibleRef = useRef(visible);
  const onCloseRef = useRef(onClose);
  const closingByPropRef = useRef(false);
  const reopenAfterCloseRef = useRef(false);
  const phaseRef = useRef<BottomSheetPhase>('closed');
  const [shouldRenderChildren, setShouldRenderChildren] = useState(visible);

  visibleRef.current = visible;
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    const owner = ownerRef.current;
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      cancelBottomSheetRequest(owner);
      queueMicrotask(() => {
        if (!mountedRef.current) {
          releaseBottomSheet(owner);
        }
      });
    };
  }, []);

  useEffect(() => {
    if (visible) {
      setShouldRenderChildren(true);
    }
  }, [visible]);

  // isOpen() 在打开动画开始前仍可能为 false，因此用同步 phase 阻止重复 show()。
  useLayoutEffect(() => {
    if (visible) {
      closingByPropRef.current = false;

      if (phaseRef.current === 'closed') {
        requestBottomSheet(ownerRef.current, {
          isEligible: () => mountedRef.current && visibleRef.current && phaseRef.current === 'closed',
          open: () => {
            if (!mountedRef.current || !visibleRef.current || phaseRef.current !== 'closed') {
              releaseBottomSheet(ownerRef.current);
              return;
            }

            phaseRef.current = 'opening';
            actionSheetRef.current?.show();
          },
        });
      } else if (phaseRef.current === 'closing') {
        reopenAfterCloseRef.current = true;
      }
      return;
    }

    reopenAfterCloseRef.current = false;
    cancelBottomSheetRequest(ownerRef.current);
    if (phaseRef.current === 'opening' || phaseRef.current === 'open') {
      phaseRef.current = 'closing';
      closingByPropRef.current = true;
      actionSheetRef.current?.hide();
    }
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
          paddingBottom: BOTTOM_SHEET_BASE_BOTTOM_PADDING,
        },
        sheetStyle,
      ]}
      defaultOverlayOpacity={overlayOpacity}
      drawUnderStatusBar={false}
      gestureEnabled={false}
      initialTranslateFactor={1}
      keyboardHandlerEnabled={keyboardAvoiding}
      onOpen={() => {
        phaseRef.current = 'open';

        if (!visibleRef.current) {
          phaseRef.current = 'closing';
          closingByPropRef.current = true;
          actionSheetRef.current?.hide();
        }
      }}
      onClose={() => {
        phaseRef.current = 'closed';
        releaseBottomSheet(ownerRef.current);
        setShouldRenderChildren(false);
        onAfterClose?.();
        if (closingByPropRef.current) {
          closingByPropRef.current = false;

          if (visibleRef.current && reopenAfterCloseRef.current) {
            reopenAfterCloseRef.current = false;
            setShouldRenderChildren(true);
            requestBottomSheet(ownerRef.current, {
              isEligible: () => mountedRef.current && visibleRef.current && phaseRef.current === 'closed',
              open: () => {
                if (!mountedRef.current || !visibleRef.current || phaseRef.current !== 'closed') {
                  releaseBottomSheet(ownerRef.current);
                  return;
                }

                phaseRef.current = 'opening';
                actionSheetRef.current?.show();
              },
            });
          }
          return;
        }
        if (visibleRef.current) {
          onCloseRef.current?.();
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
