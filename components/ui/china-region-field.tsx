import { useState } from 'react';
import { Keyboard, Pressable, Text, type TextStyle, type ViewStyle } from 'react-native';

import { MineChevronDownIcon } from '@/components/mine';
import { useDesignScale } from '@/hooks/use-design-scale';

import { ChinaRegionPickerSheet, type ChinaRegionSelection } from './china-region-picker-sheet';

type ChinaRegionFieldProps = {
  value: string;
  onChange: (nextRegion: string, selection: ChinaRegionSelection) => void;
  placeholder?: string;
  disabled?: boolean;
  containerStyle?: ViewStyle;
  textStyle?: TextStyle;
};

/**
 * 中国省市区选择字段。
 * 受控组件：外部传入 value，并在 onChange 中接收中文地区结果。
 */
export function ChinaRegionField({
  value,
  onChange,
  placeholder = '请选择省、市、区',
  disabled = false,
  containerStyle,
  textStyle,
}: ChinaRegionFieldProps) {
  const { scaleSize } = useDesignScale();
  const [pickerVisible, setPickerVisible] = useState(false);
  const hasValue = Boolean(value.trim());

  return (
    <>
      <Pressable
        accessibilityRole="button"
        disabled={disabled}
        onPress={() => {
          Keyboard.dismiss();
          setPickerVisible(true);
        }}
        style={{
          height: scaleSize(58),
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          ...(containerStyle ?? {}),
        }}>
        <Text
          style={{
            color: hasValue ? '#222222' : '#C5C5C5',
            fontSize: scaleSize(16),
            ...(textStyle ?? {}),
          }}>
          {hasValue ? value.trim() : placeholder}
        </Text>
        <MineChevronDownIcon size={scaleSize(14)} />
      </Pressable>

      <ChinaRegionPickerSheet
        visible={pickerVisible}
        initialRegionName={value}
        onClose={() => {
          Keyboard.dismiss();
          setPickerVisible(false);
        }}
        onConfirm={(selection) => {
          Keyboard.dismiss();
          onChange(selection.regionName, selection);
          setPickerVisible(false);
        }}
      />
    </>
  );
}
