import { Platform, TextInput, type TextInputProps } from 'react-native';

import { useDesignScale } from '@/hooks/use-design-scale';

type AlignedTextInputProps = TextInputProps & {
  lineHeight?: number;
};

/**
 * 单行输入框统一基线。
 * iOS 原生 TextInput 的文字基线会比 Text 偏低，这里集中做补偿。
 */
export function AlignedTextInput({ style, lineHeight, multiline, ...props }: AlignedTextInputProps) {
  const { scaleSize } = useDesignScale();
  const scaledLineHeight = typeof lineHeight === 'number' ? scaleSize(lineHeight) : undefined;
  const iosAdjustedLineHeight =
    Platform.OS === 'ios' && typeof scaledLineHeight === 'number' ? scaledLineHeight - scaleSize(1) : scaledLineHeight;

  if (multiline) {
    return <TextInput multiline style={style} {...props} />;
  }

  return (
    <TextInput
      {...props}
      multiline={false}
      style={[
        style,
        {
          paddingTop: Platform.OS === 'ios' ? scaleSize(1) : 0,
          paddingBottom: Platform.OS === 'ios' ? scaleSize(6) : 0,
          paddingHorizontal: 0,
          textAlignVertical: 'center',
          includeFontPadding: false,
          ...(iosAdjustedLineHeight ? { lineHeight: iosAdjustedLineHeight } : null),
        },
      ]}
    />
  );
}
