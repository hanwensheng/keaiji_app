import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

type BottomSheetModalProps = {
  visible: boolean;
  children: ReactNode;
  onClose?: () => void;
  closeOnOverlayPress?: boolean;
  overlayColor?: string;
  overlayOpacity?: number;
  animationDuration?: number;
  sheetStyle?: ViewStyle;
};

/**
 * 弹层隐藏时的默认位移距离。
 */
const HIDDEN_TRANSLATE_Y = 420;

/**
 * 自定义底部弹窗基础组件。
 * 负责处理遮罩、入场退场动画以及底部面板容器。
 */
export function BottomSheetModal({
  visible,
  children,
  onClose,
  closeOnOverlayPress = true,
  overlayColor = '#000000',
  overlayOpacity = 0.2,
  animationDuration = 240,
  sheetStyle,
}: BottomSheetModalProps) {
  const [mounted, setMounted] = useState(visible);
  const translateY = useRef(new Animated.Value(HIDDEN_TRANSLATE_Y)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;

  /**
   * 根据显隐状态驱动遮罩与面板动画。
   */
  useEffect(() => {
    if (visible) {
      setMounted(true);

      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: overlayOpacity,
          duration: animationDuration,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration: animationDuration,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();

      return;
    }

    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: animationDuration,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: HIDDEN_TRANSLATE_Y,
        duration: animationDuration,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setMounted(false);
      }
    });
  }, [animationDuration, backdropOpacity, overlayOpacity, translateY, visible]);

  if (!mounted) {
    return null;
  }

  return (
    <Modal
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
      transparent
      visible={mounted}>
      <View style={styles.root}>
        <Animated.View
          style={[
            StyleSheet.absoluteFillObject,
            {
              backgroundColor: overlayColor,
              opacity: backdropOpacity,
            },
          ]}
        />
        {closeOnOverlayPress ? <Pressable style={StyleSheet.absoluteFillObject} onPress={onClose} /> : null}
        <Animated.View
          style={[
            styles.sheet,
            sheetStyle,
            {
              transform: [{ translateY }],
            },
          ]}>
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  /** 整个弹层根容器。 */
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  /** 底部面板默认样式。 */
  sheet: {
    backgroundColor: '#FFFFFF',
    width: '100%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
  },
});
