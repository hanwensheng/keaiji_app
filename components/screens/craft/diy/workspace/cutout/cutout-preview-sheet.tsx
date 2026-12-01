import { Image, Pressable, Text, View } from 'react-native';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';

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

/** 抠图权益卡片皇冠图标（assets/svgs/icon_vip.svg）。 */
function CutoutVipIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path
        d="M14.9807 5.67333C14.9807 5.6802 14.9807 5.68645 14.9763 5.69332L13.5592 12.1836C13.5156 12.4122 13.3936 12.6183 13.2143 12.7666C13.035 12.9149 12.8096 12.996 12.5769 12.9959H3.41854C3.18598 12.9958 2.96073 12.9147 2.78156 12.7664C2.60239 12.6181 2.48051 12.412 2.43691 12.1836L1.01975 5.69332C1.01975 5.68645 1.01663 5.6802 1.01538 5.67333C0.976595 5.45844 1.00923 5.23677 1.10829 5.04218C1.20735 4.84758 1.3674 4.69078 1.56398 4.59571C1.76056 4.50065 1.98285 4.47255 2.1969 4.51572C2.41094 4.55889 2.60497 4.67095 2.74933 4.83478L4.85319 7.10235L7.09015 2.08545C7.09025 2.08337 7.09025 2.08129 7.09015 2.07921C7.17014 1.90571 7.29816 1.75877 7.45906 1.65578C7.61996 1.55278 7.80701 1.49805 7.99805 1.49805C8.18909 1.49805 8.37614 1.55278 8.53704 1.65578C8.69794 1.75877 8.82596 1.90571 8.90595 2.07921C8.90585 2.08129 8.90585 2.08337 8.90595 2.08545L11.1429 7.10235L13.2468 4.83478C13.3914 4.67217 13.5852 4.56121 13.7987 4.51874C14.0121 4.47627 14.2336 4.50463 14.4295 4.59949C14.6254 4.69436 14.785 4.85056 14.884 5.04437C14.983 5.23817 15.0161 5.45901 14.9782 5.67333H14.9807Z"
        fill="#DAB66A"
      />
    </Svg>
  );
}

/** 立即充值按钮右箭头图标（assets/svgs/icon_right.svg）。 */
function CutoutChevronRightIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 12 12" fill="none">
      <Path
        d="M8.64232 6.39439L4.89476 10.142C4.78916 10.2476 4.64593 10.3069 4.49658 10.3069C4.34723 10.3069 4.20401 10.2476 4.0984 10.142C3.9928 10.0363 3.93347 9.89312 3.93347 9.74377C3.93347 9.59443 3.9928 9.4512 4.0984 9.34559L7.44825 5.99668L4.09934 2.64683C4.04705 2.59454 4.00557 2.53247 3.97727 2.46415C3.94897 2.39583 3.93441 2.3226 3.93441 2.24866C3.93441 2.17471 3.94897 2.10148 3.97727 2.03316C4.00557 1.96484 4.04705 1.90277 4.09934 1.85048C4.15163 1.79819 4.21371 1.75671 4.28203 1.72841C4.35034 1.70011 4.42357 1.68555 4.49752 1.68555C4.57147 1.68555 4.64469 1.70011 4.71301 1.72841C4.78133 1.75671 4.84341 1.79819 4.8957 1.85048L8.64325 5.59804C8.6956 5.65032 8.73711 5.71243 8.7654 5.78079C8.79369 5.84915 8.80821 5.92242 8.80812 5.99641C8.80803 6.07039 8.79334 6.14363 8.76489 6.21193C8.73644 6.28022 8.69478 6.34223 8.64232 6.39439Z"
        fill="#18181B"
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
            <CutoutVipIcon size={scaleSize(16)} />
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
            <CutoutChevronRightIcon size={scaleSize(12)} />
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
            开始抠图
          </Text>
        </Pressable>
      </View>
    </BottomSheetModal>
  );
}
