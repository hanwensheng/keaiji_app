import { Dimensions, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

/**
 * 兼容 Android 全面屏手势与三键虚拟导航。
 *
 * 部分 Android 机型在边到边显示时 `safeAreaInsets.bottom` 可能不给三键导航栏高度，
 * 这里用 screen/window 高度差估算底部系统栏，只在确实检测到占用时才补偿。
 */
export function useBottomSafeSpacing(options?: {
  minimum?: number;
  extra?: number;
  iosExtra?: number;
  maxNavigationBarHeight?: number;
  fallbackAndroidInset?: number;
}) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const screenHeight = Dimensions.get('screen').height;
  const minimum = options?.minimum ?? 0;
  const extra = options?.extra ?? 0;
  const iosExtra = options?.iosExtra ?? 0;
  const maxNavigationBarHeight = options?.maxNavigationBarHeight ?? 96;
  const fallbackAndroidInset = options?.fallbackAndroidInset ?? 20;

  if (Platform.OS !== 'android') {
    return Math.max(insets.bottom + extra + iosExtra, minimum);
  }

  const systemBarsHeight = Math.max(0, screenHeight - windowHeight);
  const estimatedNavigationBarHeight = clamp(systemBarsHeight - insets.top, 0, maxNavigationBarHeight);
  const hasSystemInset = insets.bottom > 0 || estimatedNavigationBarHeight > 0;
  const bottomInset = hasSystemInset
    ? Math.max(insets.bottom, estimatedNavigationBarHeight)
    : fallbackAndroidInset;

  return Math.max(bottomInset + extra, minimum);
}
