import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from 'react-native';

import { DiyFineEditorConfirmIcon } from '@/components/diy-editor/diy-editor-icons';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { getDiyRenderedFontWeight } from '@/features/diy-editor/font-variation';
import { getDiyRemoteFontWeightVariants } from '@/features/diy-editor/font-repository';

import type { TextEditorController } from './use-text-editor';

function CloseIcon({ size }: { size: number }) {
  return <Text style={{ color: '#111111', fontSize: size, lineHeight: size }}>×</Text>;
}

export function TextFontEditorSheet({ editor }: { editor: TextEditorController }) {
  const { scaleSize } = useDesignScale();
  const bottomPadding = useBottomSafeSpacing({ minimum: scaleSize(20), iosExtra: scaleSize(16) });
  const weightVariants = getDiyRemoteFontWeightVariants(editor.fontDraft?.font);

  return (
    <BottomSheetModal visible={editor.fontVisible} onClose={editor.closeFont} closeOnOverlayPress={false} overlayOpacity={0.48} sheetStyle={{ minHeight: scaleSize(244), borderTopLeftRadius: scaleSize(18), borderTopRightRadius: scaleSize(18), backgroundColor: '#FFFFFF' }}>
      <View style={{ minHeight: scaleSize(244), paddingTop: scaleSize(18), paddingHorizontal: scaleSize(16), paddingBottom: bottomPadding, justifyContent: 'space-between' }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: scaleSize(8), paddingRight: scaleSize(4), alignItems: 'center' }}>
          {editor.fontListStatus === 'loading' ? <ActivityIndicator color='#222222' /> : null}
          {editor.fontListStatus === 'error' ? (
            <Pressable accessibilityRole='button' onPress={() => void editor.retryFonts()}><Text style={{ color: '#1C1C1E', fontSize: scaleSize(13) }}>加载失败，点击重试</Text></Pressable>
          ) : null}
          {editor.fontItems.map((font) => {
            const active = editor.fontDraft?.fontPresetKey === font.key;
            const loading = editor.fontLoadingId === font.id;
            return (
            <Pressable
              key={font.id}
              accessibilityRole='button'
              accessibilityState={{ selected: active, disabled: Boolean(editor.fontLoadingId) }}
              disabled={Boolean(editor.fontLoadingId)}
              onPress={() => void editor.selectFont(font)}
              style={{ minWidth: scaleSize(78), height: scaleSize(42), paddingHorizontal: scaleSize(10), borderWidth: active ? 1 : 0.5, borderColor: active ? '#1C1C1E' : '#E3E3E3', borderRadius: scaleSize(7), alignItems: 'center', justifyContent: 'center' }}
            >
              {font.previewImageUri ? (
                <Image source={{ uri: font.previewImageUri }} resizeMode='contain' style={{ width: scaleSize(58), height: scaleSize(26), opacity: loading ? 0 : 1 }} />
              ) : (
                <Text numberOfLines={1} style={{ color: '#1C1C1E', fontSize: scaleSize(13), opacity: loading ? 0 : 1, fontFamily: active ? editor.fontDraft?.fontFamily : undefined, fontWeight: active ? getDiyRenderedFontWeight(editor.fontDraft?.fontFamily, editor.fontDraft?.fontWeight ?? '400') : '400' }}>{font.label}</Text>
              )}
              {loading ? <View style={{ position: 'absolute' }}><ActivityIndicator size='small' color='#222222' /></View> : null}
            </Pressable>
            );
          })}
          {editor.fontDownloadError ? <Text style={{ color: '#D92D20', fontSize: scaleSize(12) }}>{editor.fontDownloadError}</Text> : null}
        </ScrollView>

        {weightVariants.length > 0 ? (
          <View style={{ marginTop: scaleSize(22) }}>
            <View style={{ position: 'absolute', left: scaleSize(12), right: scaleSize(12), top: scaleSize(8), height: 1, backgroundColor: '#D8D8D8' }} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              {weightVariants.map((variant) => {
                const active = editor.fontDraft?.fontWeight === variant.weight;
                const loading = editor.fontLoadingId === variant.id;
                return <Pressable key={variant.id} accessibilityRole='button' accessibilityState={{ selected: active, disabled: Boolean(editor.fontLoadingId) }} disabled={Boolean(editor.fontLoadingId)} onPress={() => void editor.selectFontWeight(variant.weight)} style={{ width: scaleSize(42), alignItems: 'center', opacity: loading ? 0.5 : 1 }}>
                  <View style={active ? { width: scaleSize(16), height: scaleSize(16), borderRadius: scaleSize(8), borderWidth: scaleSize(2), borderColor: '#222222', backgroundColor: '#FFFFFF' } : { width: scaleSize(8), height: scaleSize(8), borderRadius: scaleSize(4), backgroundColor: '#D8D8D8', marginTop: scaleSize(4) }} />
                  <Text numberOfLines={1} style={{ marginTop: scaleSize(7), color: '#1C1C1E', fontSize: scaleSize(11) }}>{variant.label}</Text>
                </Pressable>;
              })}
            </View>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: scaleSize(4) }}>
          <Pressable accessibilityRole='button' accessibilityLabel='取消字体编辑' onPress={editor.closeFont} style={{ width: scaleSize(42), height: scaleSize(42), alignItems: 'center', justifyContent: 'center' }}><CloseIcon size={scaleSize(30)} /></Pressable>
          <Pressable accessibilityRole='button' accessibilityLabel='确认字体编辑' disabled={Boolean(editor.fontLoadingId)} onPress={editor.confirmFont} style={{ width: scaleSize(42), height: scaleSize(42), alignItems: 'center', justifyContent: 'center', opacity: editor.fontLoadingId ? 0.35 : 1 }}><DiyFineEditorConfirmIcon size={scaleSize(30)} color='#222222' /></Pressable>
        </View>
      </View>
    </BottomSheetModal>
  );
}
