import { useMemo } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { AppleLogo } from '@/components/select/selection-page-shell';
import { AppToast } from '@/components/ui/app-toast';
import { HOT_WORK_ITEMS } from '@/features/hot-works/data';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

function BackIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 5L8 12L15 19"
        stroke="#222222"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function ShareIcon({ size }: { size: number }) {
  const nodeRadius = size * 0.12;

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M8.4 11.2L15.3 7.4"
        stroke="#222222"
        strokeWidth={1.8}
        strokeLinecap="round"
      />
      <Path
        d="M8.4 12.8L15.3 16.6"
        stroke="#222222"
        strokeWidth={1.8}
        strokeLinecap="round"
      />
      <Circle cx="6.5" cy="12" r={nodeRadius * 4.4} stroke="#222222" strokeWidth={1.8} />
      <Circle cx="17.5" cy="6" r={nodeRadius * 4.4} stroke="#222222" strokeWidth={1.8} />
      <Circle cx="17.5" cy="18" r={nodeRadius * 4.4} stroke="#222222" strokeWidth={1.8} />
    </Svg>
  );
}

function HuaweiMark({ size, color = '#222222' }: { size: number; color?: string }) {
  const petal = { width: size * 0.22, height: size * 0.38 };

  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      {[
        { top: size * 0.04, left: size * 0.39, rotate: '0deg' },
        { top: size * 0.16, left: size * 0.18, rotate: '-38deg' },
        { top: size * 0.16, left: size * 0.6, rotate: '38deg' },
        { top: size * 0.38, left: size * 0.1, rotate: '-60deg' },
        { top: size * 0.38, left: size * 0.69, rotate: '60deg' },
      ].map((item, index) => (
        <View
          key={index}
          style={{
            position: 'absolute',
            top: item.top,
            left: item.left,
            width: petal.width,
            height: petal.height,
            borderRadius: size,
            backgroundColor: color,
            transform: [{ rotate: item.rotate }],
          }}
        />
      ))}
    </View>
  );
}

function BrandMark({ brandName, size }: { brandName?: string; size: number }) {
  const normalizedBrand = brandName?.trim().toLowerCase();

  if (normalizedBrand?.includes('华为') || normalizedBrand?.includes('huawei')) {
    return <HuaweiMark size={size} color="#222222" />;
  }

  return <AppleLogo size={size} color="#222222" />;
}

function getSingleParam(value?: string | string[]) {
  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}

export function HotWorkDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ workId?: string | string[] }>();
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
  const { toastVisible, toastMessage, showToast } = useTransientToast();
  const workId = getSingleParam(params.workId);

  const selectedWork = useMemo(
    () => HOT_WORK_ITEMS.find((item) => item.id === workId) ?? HOT_WORK_ITEMS[0],
    [workId]
  );

  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
      <View
        style={{
          paddingTop: insets.top + scaleSize(10),
          paddingHorizontal: scaleSize(20),
          paddingBottom: scaleSize(14),
          flexDirection: 'row',
          alignItems: 'center',
        }}>
        <Pressable
          onPress={() => router.back()}
          style={{
            width: scaleSize(24),
            height: scaleSize(24),
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <BackIcon size={scaleSize(24)} />
        </Pressable>

        <Text
          style={{
            marginLeft: scaleSize(8),
            color: '#222222',
            fontSize: scaleSize(16),
            lineHeight: scaleSize(18),
            fontWeight: '500',
          }}>
          作品详情
        </Text>

        <View style={{ flex: 1 }} />

        <Pressable
          onPress={() => showToast('分享链接暂未接入')}
          style={{
            width: scaleSize(24),
            height: scaleSize(24),
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <ShareIcon size={scaleSize(20)} />
        </Pressable>
      </View>

      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingBottom: scaleSize(32),
        }}>
        <Image
          source={selectedWork.previewSource}
          resizeMode="contain"
          style={{
            width: scaleSize(305),
            height: scaleSize(600),
            alignSelf: 'center',
            marginTop: scaleSize(18),
          }}
        />

        <View
          style={{
            marginTop: scaleSize(16),
            flexDirection: 'row',
            alignSelf: 'center',
            alignItems: 'center',
            gap: scaleSize(5),
          }}>
          <BrandMark brandName={selectedWork.brandName} size={scaleSize(12)} />
          <Text
            style={{
              color: '#4B4B4B',
              fontSize: scaleSize(12),
              lineHeight: scaleSize(14),
              fontWeight: '400',
            }}>
            {selectedWork.modelLabel}
          </Text>
        </View>
      </ScrollView>

      <AppToast
        visible={toastVisible}
        message={toastMessage}
        bottomOffset={Math.max(insets.bottom, 0) + scaleSize(24)}
      />
    </View>
  );
}
