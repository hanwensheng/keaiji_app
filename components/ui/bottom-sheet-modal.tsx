import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Easing,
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
const BOTTOM_SHEET_OPEN_DURATION_MS = 180;
const BOTTOM_SHEET_CLOSE_DURATION_MS = 150;
const BOTTOM_SHEET_OPEN_TRANSLATE_Y = 28;
const BOTTOM_SHEET_CLOSE_TRANSLATE_Y = 18;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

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
  const visibleRef = useRef(visible);
  const onAfterCloseRef = useRef(onAfterClose);
  const overlayOpacityRef = useRef(overlayOpacity);
  const isMountedRef = useRef(visible);
  const openAfterFrameRef = useRef<ReturnType<typeof requestAnimationFrame> | null>(null);
  const closeAfterFrameRef = useRef<ReturnType<typeof requestAnimationFrame> | null>(null);
  const [isMounted, setIsMounted] = useState(visible);
  const sheetOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(BOTTOM_SHEET_OPEN_TRANSLATE_Y)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;

  visibleRef.current = visible;
  onAfterCloseRef.current = onAfterClose;
  overlayOpacityRef.current = overlayOpacity;

  useEffect(() => {
    if (visible && closeAfterFrameRef.current) {
      cancelAnimationFrame(closeAfterFrameRef.current);
      closeAfterFrameRef.current = null;
    }

    sheetOpacity.stopAnimation();
    sheetTranslateY.stopAnimation();
    backdropOpacity.stopAnimation();

    if (visible) {
      const startOpenAnimation = () => {
        sheetOpacity.setValue(0);
        sheetTranslateY.setValue(BOTTOM_SHEET_OPEN_TRANSLATE_Y);
        backdropOpacity.setValue(0);

        const animation = Animated.parallel([
          Animated.timing(sheetOpacity, {
            toValue: 1,
            duration: BOTTOM_SHEET_OPEN_DURATION_MS,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(sheetTranslateY, {
            toValue: 0,
            duration: BOTTOM_SHEET_OPEN_DURATION_MS,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(backdropOpacity, {
            toValue: overlayOpacityRef.current,
            duration: BOTTOM_SHEET_OPEN_DURATION_MS,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]);

        animation.start();
        return animation;
      };

      if (!isMountedRef.current) {
        isMountedRef.current = true;
        setIsMounted(true);
        openAfterFrameRef.current = requestAnimationFrame(() => {
          openAfterFrameRef.current = null;
          if (visibleRef.current) {
            startOpenAnimation();
          }
        });

        return () => {
          if (openAfterFrameRef.current) {
            cancelAnimationFrame(openAfterFrameRef.current);
            openAfterFrameRef.current = null;
          }
        };
      }

      const animation = startOpenAnimation();
      return animation.stop;
    }

    if (!isMountedRef.current) {
      return;
    }

    const animation = Animated.parallel([
      Animated.timing(sheetOpacity, {
        toValue: 0,
        duration: BOTTOM_SHEET_CLOSE_DURATION_MS,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(sheetTranslateY, {
        toValue: BOTTOM_SHEET_CLOSE_TRANSLATE_Y,
        duration: BOTTOM_SHEET_CLOSE_DURATION_MS,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: BOTTOM_SHEET_CLOSE_DURATION_MS,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);

    animation.start(({ finished }) => {
      if (!finished || visibleRef.current) {
        return;
      }

      isMountedRef.current = false;
      setIsMounted(false);
      // 等待原生 Modal 从树上撤下，再执行导航、导出等后续动作。
      closeAfterFrameRef.current = requestAnimationFrame(() => {
        closeAfterFrameRef.current = null;
        if (!visibleRef.current) {
          onAfterCloseRef.current?.();
        }
      });
    });

    return animation.stop;
  }, [backdropOpacity, sheetOpacity, sheetTranslateY, visible]);

  useEffect(() => {
    return () => {
      if (closeAfterFrameRef.current) {
        cancelAnimationFrame(closeAfterFrameRef.current);
      }
      if (openAfterFrameRef.current) {
        cancelAnimationFrame(openAfterFrameRef.current);
      }
    };
  }, []);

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
      visible={isMounted}>
      <View style={styles.root}>
        <AnimatedPressable
          accessibilityRole="button"
          disabled={!closeOnOverlayPress}
          onPress={onClose}
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: overlayColor, opacity: backdropOpacity },
          ]}
        />
        {keyboardAvoiding ? (
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            pointerEvents="box-none"
            style={styles.contentHost}>
            <Animated.View
              style={{ opacity: sheetOpacity, transform: [{ translateY: sheetTranslateY }] }}>
              {content}
            </Animated.View>
          </KeyboardAvoidingView>
        ) : (
          <View pointerEvents="box-none" style={styles.contentHost}>
            <Animated.View
              style={{ opacity: sheetOpacity, transform: [{ translateY: sheetTranslateY }] }}>
              {content}
            </Animated.View>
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
