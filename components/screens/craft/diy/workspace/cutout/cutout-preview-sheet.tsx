import { Image, Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';

/** 抠图次数由调用方提供；充值和抠图操作留待后续接入。 */
export function CutoutPreviewSheet({ sourceUri, remainingCount, onClose, onRecharge, onStart, onAfterClose }: {
  sourceUri?: string;
  remainingCount: number;
  onClose: () => void;
  onRecharge: () => void;
  onStart: () => void;
  onAfterClose: () => void;
}) {
  const { scaleSize } = useDesignScale();
  const bottomPadding = useBottomSafeSpacing({ minimum: scaleSize(20), iosExtra: scaleSize(16) });
  const hasCredits = remainingCount > 0;

  return (
    <BottomSheetModal visible={Boolean(sourceUri)} onClose={onClose} onAfterClose={onAfterClose} overlayOpacity={0.48}
      sheetStyle={{ backgroundColor: '#FFFFFF', borderTopLeftRadius: scaleSize(18), borderTopRightRadius: scaleSize(18) }}>
      <View style={{ paddingHorizontal: scaleSize(20), paddingBottom: bottomPadding }}>
        <View style={{ height: scaleSize(60), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: scaleSize(16), fontWeight: '600', color: '#1C1C1E' }}>抠图</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="关闭抠图弹窗" onPress={onClose} hitSlop={10}>
            <Svg width={scaleSize(24)} height={scaleSize(24)} viewBox="0 0 24 24"><Path d="M5 5L19 19M19 5L5 19" stroke="#1C1C1E" strokeWidth={1.8} strokeLinecap="round" /></Svg>
          </Pressable>
        </View>
        <View style={{ height: scaleSize(76), borderRadius: scaleSize(12), backgroundColor: '#24221E', flexDirection: 'row', alignItems: 'center', paddingHorizontal: scaleSize(16) }}>
          <View style={{ width: scaleSize(32), height: scaleSize(32), borderRadius: scaleSize(16), backgroundColor: '#51452E', alignItems: 'center', justifyContent: 'center', marginRight: scaleSize(10) }}>
            <Text style={{ color: '#EAC77C', fontSize: scaleSize(16) }}>♛</Text>
          </View>
          <View style={{ flex: 1 }}>
            {hasCredits ? (
              <Text style={{ color: '#D5C5A3', fontSize: scaleSize(12) }}>剩余抠图次数 <Text style={{ color: '#F0CA7B', fontSize: scaleSize(24), fontWeight: '700' }}>{remainingCount}</Text> 次</Text>
            ) : (
              <>
                <Text style={{ color: '#FFFFFF', fontSize: scaleSize(14), fontWeight: '600' }}>轻松抠图 更便捷</Text>
                <Text style={{ color: '#A79C88', fontSize: scaleSize(10), marginTop: scaleSize(3) }}>开通即享智能抠图权益</Text>
              </>
            )}
          </View>
          <Pressable onPress={onRecharge} accessibilityRole="button" accessibilityLabel="立即充值" style={{ backgroundColor: '#EBC77C', borderRadius: scaleSize(20), paddingHorizontal: scaleSize(14), height: scaleSize(36), justifyContent: 'center' }}>
            <Text style={{ color: '#29251D', fontSize: scaleSize(12), fontWeight: '600' }}>立即充值 ›</Text>
          </Pressable>
        </View>
        <View style={{ marginTop: scaleSize(16), width: '100%', aspectRatio: 1, borderWidth: 1, borderColor: '#C8C8C8', borderRadius: scaleSize(6), backgroundColor: '#F3F4F5', overflow: 'hidden' }}>
          {sourceUri ? <Image source={{ uri: sourceUri }} resizeMode="contain" style={{ width: '100%', height: '100%' }} /> : null}
        </View>
        <Pressable onPress={onStart} disabled={!hasCredits} accessibilityRole="button" accessibilityState={{ disabled: !hasCredits }} style={{ marginTop: scaleSize(20), height: scaleSize(56), borderRadius: scaleSize(28), backgroundColor: hasCredits ? '#202124' : '#E7E7E7', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#FFFFFF', fontSize: scaleSize(14), fontWeight: '600' }}>开始抠图</Text>
        </Pressable>
      </View>
    </BottomSheetModal>
  );
}
