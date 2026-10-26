import type { TextStyle } from 'react-native';

type ButtonLabelStyleOptions = {
  color: TextStyle['color'];
  fontSize: number;
  fontWeight: TextStyle['fontWeight'];
};

export function createButtonLabelStyle(options: ButtonLabelStyleOptions): TextStyle {
  return {
    color: options.color,
    fontSize: options.fontSize,
    fontWeight: options.fontWeight,
    textAlign: 'center',
    includeFontPadding: false,
    paddingVertical: 0,
  };
}
