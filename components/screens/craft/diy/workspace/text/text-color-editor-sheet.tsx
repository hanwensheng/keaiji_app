/**
 * S5 文字模块：从旧工作区迁入，保留既有 UI、状态与事件顺序。
 * 草稿写回和素材操作由 features/diy 领域持有；本文件只协调 UI，不创建第二份草稿或历史栈。
 */
import { Image, Pressable, ScrollView, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DiyFineEditorConfirmIcon } from '@/components/diy-editor/diy-editor-icons';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { useDesignScale } from '@/hooks/use-design-scale';

import { getTextCheckmarkColor, hsvToHex, type TextEditorController } from './use-text-editor';

function SheetAction({ label, onPress, confirm = false }: { label: string; onPress: () => void; confirm?: boolean }) {
  const { scaleSize } = useDesignScale();
  return <Pressable accessibilityRole='button' accessibilityLabel={label} hitSlop={10} onPress={onPress} style={{ width: scaleSize(42), height: scaleSize(42), alignItems: 'center', justifyContent: 'center' }}>{confirm ? <DiyFineEditorConfirmIcon size={scaleSize(30)} color='#222222' /> : <Svg width={scaleSize(30)} height={scaleSize(30)} viewBox='0 0 16 16' fill='none'><Path d='M4 4L12 12M12 4L4 12' stroke='#111111' strokeWidth={1.8} strokeLinecap='round' /></Svg>}</Pressable>;
}

/** 受控 UI：开关、临时值与确认/取消均由对应操作 Hook 提供，布局沿用旧版。 */
export function TextColorEditorSheet({ editor }: { editor: TextEditorController }) {
  const { scaleSize } = useDesignScale();
  const insets = useSafeAreaInsets();
  const { colorDraft, colorPickerDraft, colorItems, selectedColorItemKey, colorPickerLayout, hueSliderLayout } = editor;

  return (
    <BottomSheetModal visible={Boolean(colorDraft)} onClose={editor.closeColor} closeOnOverlayPress={false} overlayOpacity={0.48} sheetStyle={{ minHeight: scaleSize(244), borderTopLeftRadius: scaleSize(18), borderTopRightRadius: scaleSize(18), backgroundColor: '#FFFFFF' }}>
      {colorDraft ? <View style={{ paddingTop: scaleSize(24), paddingHorizontal: scaleSize(16), paddingBottom: Math.max(insets.bottom, scaleSize(20)) }}>
        {colorPickerDraft ? <View style={{ minHeight: scaleSize(192), justifyContent: 'space-between' }}>
          <View>
            <View accessibilityRole='adjustable' accessibilityLabel='文字颜色明度和饱和度' onLayout={editor.onColorPickerLayout} onMoveShouldSetResponder={() => true} onStartShouldSetResponder={() => true} onResponderGrant={editor.handleColorPickerPress} onResponderMove={editor.handleColorPickerPress} style={{ height: scaleSize(96), overflow: 'hidden', borderRadius: scaleSize(12) }}>
              {(() => { const color = colorPickerDraft; const left = color.saturation * (colorPickerLayout?.width ?? 0); const top = (1 - color.value) * (colorPickerLayout?.height ?? 0); return <><Svg pointerEvents='none' width='100%' height='100%' viewBox='0 0 100 100' preserveAspectRatio='none'><Defs><LinearGradient id='text-color-picker-white' x1='0' x2='1' y1='0' y2='0'><Stop offset='0' stopColor='#FFFFFF' /><Stop offset='1' stopColor='#FFFFFF' stopOpacity='0' /></LinearGradient><LinearGradient id='text-color-picker-black' x1='0' x2='0' y1='0' y2='1'><Stop offset='0' stopColor='#000000' stopOpacity='0' /><Stop offset='1' stopColor='#000000' /></LinearGradient></Defs><Rect width='100' height='100' fill={hsvToHex({ ...color, saturation: 1, value: 1 })} /><Rect width='100' height='100' fill='url(#text-color-picker-white)' /><Rect width='100' height='100' fill='url(#text-color-picker-black)' /></Svg><View pointerEvents='none' style={{ position: 'absolute', left: left - scaleSize(7), top: top - scaleSize(7), width: scaleSize(14), height: scaleSize(14), borderRadius: scaleSize(7), borderColor: '#FFFFFF', borderWidth: scaleSize(2) }} /></>; })()}
            </View>
            <View accessibilityRole='adjustable' ref={editor.hueSliderRef} accessibilityLabel='文字色相' onLayout={editor.onHueSliderLayout} onMoveShouldSetResponder={() => true} onStartShouldSetResponder={() => true} onResponderGrant={editor.handleHueSliderPress} onResponderMove={editor.handleHueSliderPress} style={{ height: scaleSize(28), justifyContent: 'center', marginTop: scaleSize(8) }}>
              {(() => { const hue = colorPickerDraft.hue; const left = (hue / 360) * (hueSliderLayout?.width ?? 0); return <><Svg pointerEvents='none' width='100%' height={scaleSize(2)}><Defs><LinearGradient id='text-hue-slider' x1='0' x2='1' y1='0' y2='0'><Stop offset='0' stopColor='#FF0000' /><Stop offset='0.17' stopColor='#FFFF00' /><Stop offset='0.33' stopColor='#00FF00' /><Stop offset='0.5' stopColor='#00FFFF' /><Stop offset='0.67' stopColor='#0000FF' /><Stop offset='0.83' stopColor='#FF00FF' /><Stop offset='1' stopColor='#FF0000' /></LinearGradient></Defs><Rect width='100%' height={scaleSize(2)} fill='url(#text-hue-slider)' /></Svg><View pointerEvents='none' style={{ position: 'absolute', left: left - scaleSize(7), top: scaleSize(7), width: scaleSize(14), height: scaleSize(14), borderRadius: scaleSize(7), borderColor: '#1C1C1E', borderWidth: scaleSize(1.5), backgroundColor: '#FFFFFF' }} /></>; })()}
            </View>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: scaleSize(4) }}><SheetAction label='取消取色' onPress={editor.cancelColorPicker} /><SheetAction label='确认取色' onPress={editor.confirmColorPicker} confirm /></View>
        </View> : <View style={{ minHeight: scaleSize(226), justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: scaleSize(38) }}>
            <Pressable accessibilityRole='button' accessibilityLabel='打开文字取色器' hitSlop={8} onPress={editor.openColorPicker} style={{ width: scaleSize(22), height: scaleSize(22), borderRadius: scaleSize(11), borderWidth: 1, borderColor: '#0000001A', overflow: 'hidden' }}><Image source={require('@/assets/images/ui/diy-editor/color-picker.png')} style={{ width: 22, height: 22 }} /></Pressable>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1, marginLeft: scaleSize(12) }} contentContainerStyle={{ alignItems: 'center', gap: scaleSize(12), paddingRight: scaleSize(2) }}>
              {colorItems.map((item) => { const active = item.key === selectedColorItemKey; return <Pressable key={item.key} accessibilityRole='button' accessibilityState={{ selected: active }} hitSlop={8} onPress={() => editor.selectColor(item.color)} style={{ width: scaleSize(22), height: scaleSize(22), borderRadius: scaleSize(11), alignItems: 'center', justifyContent: 'center', backgroundColor: item.color, borderWidth: 1, borderColor: '#0000001A' }}>{active ? <DiyFineEditorConfirmIcon size={scaleSize(16)} color={getTextCheckmarkColor(item.color)} /> : null}</Pressable>; })}
            </ScrollView>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: scaleSize(4) }}><SheetAction label='取消文字颜色编辑' onPress={editor.closeColor} /><SheetAction label='确认文字颜色编辑' onPress={editor.confirmColor} confirm /></View>
        </View>}
      </View> : null}
    </BottomSheetModal>
  );
}
