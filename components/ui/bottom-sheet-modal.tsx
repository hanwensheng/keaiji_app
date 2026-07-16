import {
  type ReactNode,
  useEffect,
  useRef,
} from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

const BOTTOM_SHEET_BASE_BOTTOM_PADDING = 0;

type BottomSheetModalProps = {
  visible: boolean;
  children: ReactNode;
  onClose?: () => void;
  onAfterClose?: () => void;
  closeOnOverlayPress?: boolean;
  overlayColor?: string;
  overlayOpacity?: number;
  sheetStyle?: StyleProp<ViewStyle>;
  keyboardAvoiding?: boolean;
};

/**
 * 完全受 visible 控制的底部弹层，避免命令式 show/hide 与页面状态不同步。
 */
export function BottomSheetModal({
  visible,
  children,
  onClose,
  onAfterClose,
  closeOnOverlayPress = true,
  overlayColor = '#000000',
  overlayOpacity = 0.2,
  sheetStyle,
  keyboardAvoiding = false,
}: BottomSheetModalProps) {
  const previousVisibleRef = useRef(visible);
  const visibleRef = useRef(visible);
  const onAfterCloseRef = useRef(onAfterClose);

  visibleRef.current = visible;
  onAfterCloseRef.current = onAfterClose;

  useEffect(() => {
    const wasVisible = previousVisibleRef.current;
    previousVisibleRef.current = visible;

    if (!wasVisible || visible) {
      return;
    }

    // 等待 visible=false 提交到原生层，再执行导航、导出等后续动作。
    const frame = requestAnimationFrame(() => {
      if (!visibleRef.current) {
        onAfterCloseRef.current?.();
      }
    });

    return () => cancelAnimationFrame(frame);
  }, [visible]);

  const content = (
    <View
      accessibilityViewIsModal
      style={[
        styles.sheet,
        {
          paddingBottom: BOTTOM_SHEET_BASE_BOTTOM_PADDING,
        },
        sheetStyle,
      ]}>
      {children}
    </View>
  );

  return (
    <Modal
      animationType="none"
      navigationBarTranslucent
      onRequestClose={() => {
        if (closeOnOverlayPress) {
          onClose?.();
        }
      }}
      statusBarTranslucent
      transparent
      visible={visible}>
      <View style={styles.root}>
        <Pressable
          accessibilityRole="button"
          disabled={!closeOnOverlayPress}
          onPress={onClose}
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: overlayColor,
              opacity: overlayOpacity,
            },
          ]}
        />
        {keyboardAvoiding ? (
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            pointerEvents="box-none"
            style={styles.contentHost}>
            {content}
          </KeyboardAvoidingView>
        ) : (
          <View pointerEvents="box-none" style={styles.contentHost}>
            {content}
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  contentHost: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    overflow: 'hidden',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: '#FFFFFF',
  },
});
