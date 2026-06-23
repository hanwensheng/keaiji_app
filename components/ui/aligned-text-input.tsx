import { Platform, TextInput, type TextInputProps } from 'react-native';

type AlignedTextInputProps = TextInputProps;

/**
 * 单行输入框统一基线。
 * 单行 TextInput 在 iOS 上使用固定高度时不能再叠加非对称 padding，
 * 否则文字会明显偏离垂直中心。
 */
export function AlignedTextInput({ style, multiline, ...props }: AlignedTextInputProps) {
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
          paddingTop: 0,
          paddingBottom: 0,
          paddingHorizontal: 0,
          ...(Platform.OS === 'android'
            ? {
                textAlignVertical: 'center' as const,
                includeFontPadding: false,
              }
            : null),
        },
      ]}
    />
  );
}
