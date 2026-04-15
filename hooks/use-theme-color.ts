import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

/**
 * 根据当前主题模式返回颜色值，支持 props 覆盖默认主题色。
 */
export function useThemeColor(props: { light?: string; dark?: string }, colorName: 'text' | 'background' | 'tint') {
  const theme = useColorScheme() ?? 'light';
  const colorFromProps = props[theme];

  return colorFromProps || Colors[theme][colorName];
}
