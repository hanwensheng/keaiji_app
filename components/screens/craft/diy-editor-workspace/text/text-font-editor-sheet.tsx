import { Pressable, ScrollView, Text, View } from 'react-native';

import { DIY_TEXT_FONT_PRESETS } from '@/features/diy-editor/constants';
import { DiyFineEditorConfirmIcon } from '@/components/diy-editor/diy-editor-icons';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';

import type { TextEditorController } from './use-text-editor';

function CloseIcon({ size }: { size: number }) {
  return <Text style={{ color: '#111111', fontSize: size, lineHeight: size }}>×</Text>;
}

export function TextFontEditorSheet({ editor }: { editor: TextEditorController }) {
  const { scaleSize } = useDesignScale();
  const bottomPadding = useBottomSafeSpacing({ minimum: scaleSize(20), iosExtra: scaleSize(16) });

  return (
    <BottomSheetModal visible={editor.fontVisible} onClose={editor.closeFont} closeOnOverlayPress={false} overlayOpacity={0.48} sheetStyle={{ minHeight: scaleSize(244), borderTopLeftRadius: scaleSize(18), borderTopRightRadius: scaleSize(18), backgroundColor: '#FFFFFF' }}>
      <View style={{ minHeight: scaleSize(244), paddingTop: scaleSize(18), paddingHorizontal: scaleSize(16), paddingBottom: bottomPadding, justifyContent: 'space-between' }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: scaleSize(8), paddingRight: scaleSize(4) }}>
          {DIY_TEXT_FONT_PRESETS.slice(0, 6).map((preset, index) => (
            <Pressable
              key={preset.key}
              accessibilityRole='button'
              accessibilityState={{ selected: index === 0 }}
              // 当前字体与字重仅按产品范围展示，不写入文字图层。
              onPress={() => undefined}
              style={{ minWidth: scaleSize(78), height: scaleSize(42), paddingHorizontal: scaleSize(10), borderWidth: index === 0 ? 1 : 0.5, borderColor: index === 0 ? '#1C1C1E' : '#E3E3E3', borderRadius: scaleSize(7), alignItems: 'center', justifyContent: 'center' }}
            >
              <Text numberOfLines={1} style={{ color: '#1C1C1E', fontSize: scaleSize(13), fontFamily: preset.fontFamily, fontWeight: preset.fontWeight }}>{preset.previewText}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <View style={{ marginTop: scaleSize(22) }}>
          <View style={{ position: 'absolute', left: scaleSize(12), right: scaleSize(12), top: scaleSize(8), height: 1, backgroundColor: '#D8D8D8' }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {['超细', '细', '正常', '中', '加粗'].map((label, index) => (
              <View key={label} style={{ width: scaleSize(32), alignItems: 'center' }}>
                <View style={index === 2 ? { width: scaleSize(16), height: scaleSize(16), borderRadius: scaleSize(8), borderWidth: scaleSize(2), borderColor: '#222222', backgroundColor: '#FFFFFF' } : { width: scaleSize(8), height: scaleSize(8), borderRadius: scaleSize(4), backgroundColor: '#D8D8D8', marginTop: scaleSize(4) }} />
                <Text style={{ marginTop: scaleSize(7), color: '#1C1C1E', fontSize: scaleSize(11) }}>{label}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: scaleSize(4) }}>
          <Pressable accessibilityRole='button' accessibilityLabel='取消字体编辑' onPress={editor.closeFont} style={{ width: scaleSize(42), height: scaleSize(42), alignItems: 'center', justifyContent: 'center' }}><CloseIcon size={scaleSize(30)} /></Pressable>
          <Pressable accessibilityRole='button' accessibilityLabel='确认字体编辑' onPress={editor.closeFont} style={{ width: scaleSize(42), height: scaleSize(42), alignItems: 'center', justifyContent: 'center' }}><DiyFineEditorConfirmIcon size={scaleSize(30)} color='#222222' /></Pressable>
        </View>
      </View>
    </BottomSheetModal>
  );
}
