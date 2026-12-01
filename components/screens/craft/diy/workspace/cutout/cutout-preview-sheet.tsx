import { Image, Pressable, Text, View } from 'react-native';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';

import IconRight from '@/assets/svgs/icon_right.svg';
import IconVip from '@/assets/svgs/icon_vip.svg';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';

function CutoutCloseIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path
        d="M15.7131 14.3274C16.0956 14.71 16.0956 15.3304 15.7131 15.7129C15.5218 15.9042 15.271 16 15.0204 16C14.7698 16 14.519 15.9042 14.3277 15.7129L8.00012 9.38549L1.67252 15.7129C1.48123 15.9042 1.23042 16 0.979854 16C0.729288 16 0.478477 15.9042 0.287184 15.7129C-0.0954014 15.3304 -0.0954014 14.71 0.287184 14.3274L6.61454 7.99994L0.286939 1.67249C-0.0956463 1.28991 -0.0956463 0.669509 0.286939 0.286932C0.669524 -0.0956441 1.28994 -0.0956441 1.67252 0.286932L8.00012 6.61438L14.3275 0.287177C14.7101 -0.0953992 15.3305 -0.0953992 15.7131 0.287177C16.0956 0.669754 16.0956 1.29015 15.7131 1.67273L9.38546 8.00018L15.7131 14.3276V14.3274Z"
        fill="#1C1C1E"
      />
    </Svg>
  );
}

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
  const bottomPadding = useBottomSafeSpacing({ minimum: scaleSize(20), extra: scaleSize(4) });
  const hasCredits = remainingCount > 0;

  return (
    <BottomSheetModal
      visible={Boolean(sourceUri)}
      onClose={onClose}
      onAfterClose={onAfterClose}
      overlayOpacity={0.5}
      sheetStyle={{ backgroundColor: '#FFFFFF', borderTopLeftRadius: scaleSize(24), borderTopRightRadius: scaleSize(24) }}
    >
      <View style={{ paddingHorizontal: scaleSize(20), paddingBottom: bottomPadding }}>
        <View style={{ height: scaleSize(62), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: scaleSize(16), lineHeight: scaleSize(22), fontWeight: '600', color: '#000000', includeFontPadding: false }}>抠图</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="关闭抠图弹窗" onPress={onClose} hitSlop={10}>
            <CutoutCloseIcon size={scaleSize(16)} />
          </Pressable>
        </View>

        <View
          style={{
            height: scaleSize(76),
            borderRadius: scaleSize(16),
            backgroundColor: '#18181B',
            overflow: 'hidden',
            position: 'relative',
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: scaleSize(20),
          }}
        >
          <Svg
            pointerEvents="none"
            width={scaleSize(220)}
            height={scaleSize(220)}
            viewBox="0 0 220 220"
            style={{ position: 'absolute', right: scaleSize(-74), top: scaleSize(-84) }}
          >
            <Defs>
              <RadialGradient id="cutout-vip-glow" cx="50%" cy="50%" rx="50%" ry="50%">
                <Stop offset="0" stopColor="#CAA44C" stopOpacity="0.36" />
                <Stop offset="0.45" stopColor="#CAA44C" stopOpacity="0.22" />
                <Stop offset="0.75" stopColor="#CAA44C" stopOpacity="0.08" />
                <Stop offset="1" stopColor="#CAA44C" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Circle cx="110" cy="110" r="110" fill="url(#cutout-vip-glow)" />
          </Svg>

          <View
            style={{
              width: scaleSize(32),
              height: scaleSize(32),
              borderRadius: scaleSize(16),
              backgroundColor: 'rgba(218, 182, 106, 0.15)',
              alignItems: 'center',
              justifyContent: 'center',
              marginRight: scaleSize(8),
            }}
          >
            <IconVip width={scaleSize(16)} height={scaleSize(16)} />
          </View>

          <View style={{ flex: 1, marginRight: scaleSize(8) }}>
            {hasCredits ? (
              <Text numberOfLines={1} style={{ color: '#D5C5A3', fontSize: scaleSize(12), includeFontPadding: false }}>
                剩余抠图次数 <Text style={{ color: '#DAB66A', fontSize: scaleSize(22), fontWeight: '700' }}>{remainingCount}</Text> 次
              </Text>
            ) : (
              <>
                <Text numberOfLines={1} style={{ color: '#FFFFFF', fontSize: scaleSize(15), lineHeight: scaleSize(19), fontWeight: '700', includeFontPadding: false }}>
                  轻松抠图 更便捷
                </Text>
                <Text
                  numberOfLines={1}
                  style={{ color: 'rgba(255, 255, 255, 0.31)', fontSize: scaleSize(11), lineHeight: scaleSize(14), fontWeight: '400', marginTop: scaleSize(3), includeFontPadding: false }}
                >
                  开通即享-智能抠图权益
                </Text>
              </>
            )}
          </View>

          <Pressable
            onPress={onRecharge}
            accessibilityRole="button"
            accessibilityLabel="立即充值"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: '#DAB66A',
              borderRadius: scaleSize(18),
              paddingLeft: scaleSize(16),
              paddingRight: scaleSize(12),
              gap: scaleSize(4),
              height: scaleSize(36),
              minWidth: scaleSize(96),
              flexShrink: 0,
            }}
          >
            <Text style={{ color: '#18181B', fontSize: scaleSize(13), lineHeight: scaleSize(16.25), fontWeight: '500', includeFontPadding: false }}>
              立即充值
            </Text>
            <IconRight width={scaleSize(12)} height={scaleSize(12)} />
          </Pressable>
        </View>

        <View
          style={{
            marginTop: scaleSize(16),
            width: '100%',
            aspectRatio: 1,
            borderWidth: 1,
            borderColor: '#8F96A1',
            borderRadius: scaleSize(8),
            backgroundColor: '#F2F4F5',
            overflow: 'hidden',
          }}
        >
          {sourceUri ? <Image source={{ uri: sourceUri }} resizeMode="contain" style={{ width: '100%', height: '100%' }} /> : null}
        </View>

        <Pressable
          onPress={onStart}
          disabled={!hasCredits}
          accessibilityRole="button"
          accessibilityState={{ disabled: !hasCredits }}
          style={{
            marginTop: scaleSize(20),
            height: scaleSize(56),
            borderRadius: scaleSize(28),
            backgroundColor: hasCredits ? '#262629' : 'rgba(38, 38, 41, 0.1)',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: '#FFFFFF', fontSize: scaleSize(16), lineHeight: scaleSize(18), fontWeight: '700', includeFontPadding: false }}>
            {hasCredits ? '开始抠图（消耗1次）' : '开始抠图'}
          </Text>
        </Pressable>
      </View>
    </BottomSheetModal>
  );
}
