import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

export function useThemeColor(props: { light?: string; dark?: string }, colorName: 'text' | 'background' | 'tint') {
  const theme = useColorScheme() ?? 'light';
  const colorFromProps = props[theme];

  return colorFromProps || Colors[theme][colorName];
}
