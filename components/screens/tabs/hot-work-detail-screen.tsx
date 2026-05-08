import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useEffect, useMemo, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { getHotWorkDetailById, type HotWorkItem } from '@/features/hot-works/data';
import { useDesignScale } from '@/hooks/use-design-scale';
import { pickFirstParam } from '@/utils/route-params';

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
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M8.3 8.2H6.4C5.3 8.2 4.4 9.1 4.4 10.2V17.6C4.4 18.7 5.3 19.6 6.4 19.6H13.8C14.9 19.6 15.8 18.7 15.8 17.6V15.7"
        stroke="#2D2D2D"
        strokeWidth={1.8}
        strokeLinecap="round"
      />
      <Path
        d="M10.2 13.8L19.6 4.4"
        stroke="#2D2D2D"
        strokeWidth={1.8}
        strokeLinecap="round"
      />
      <Path
        d="M13.8 4.4H19.6V10.2"
        stroke="#2D2D2D"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function HotWorkDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const params = useLocalSearchParams<{
    title?: string | string[];
    brandName?: string | string[];
    modelLabel?: string | string[];
    craftLabel?: string | string[];
    materialLabel?: string | string[];
    heatLabel?: string | string[];
    previewUri?: string | string[];
    id?: string | string[];
  }>();

  const id = pickFirstParam(params.id);
  const title = pickFirstParam(params.title) || '';
  const brandName = pickFirstParam(params.brandName) || '';
  const modelLabel = pickFirstParam(params.modelLabel) || '';
  const craftLabel = pickFirstParam(params.craftLabel) || '';
  const materialLabel = pickFirstParam(params.materialLabel) || '';
  const heatLabel = pickFirstParam(params.heatLabel) || '';
  const previewUri = pickFirstParam(params.previewUri) || '';
  const fallbackDetail = useMemo<HotWorkItem | undefined>(() => {
    if (!id) {
      return undefined;
    }

    return {
      id,
      title,
      categories: heatLabel ? [heatLabel] : [],
      brandName: brandName || undefined,
      modelLabel,
      craftLabel,
      materialLabel,
      heatLabel,
      previewUri: previewUri || undefined,
    };
  }, [brandName, craftLabel, heatLabel, id, materialLabel, modelLabel, previewUri, title]);
  const [detail, setDetail] = useState<HotWorkItem | undefined>(fallbackDetail);

  useEffect(() => {
    let isMounted = true;

    if (!id) {
      setDetail(fallbackDetail);
      return () => {
        isMounted = false;
      };
    }

    const detailId = id;

    async function loadDetail() {
      const nextDetail = await getHotWorkDetailById(detailId, fallbackDetail);

      if (isMounted) {
        setDetail(nextDetail ?? fallbackDetail);
      }
    }

    void loadDetail();

    return () => {
      isMounted = false;
    };
  }, [fallbackDetail, id]);

  const imageHeight = Math.min(scaleSize(620), screenHeight * 0.7);
  const imageWidth = screenWidth - scaleSize(28) * 2;

  return (
    <View style={{ flex: 1, backgroundColor: '#F2F2F2' }}>
      <View
        style={{
          paddingTop: insets.top + scaleSize(10),
          paddingHorizontal: scaleSize(14),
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
            color: '#1E1E1E',
            fontSize: scaleSize(16),
            lineHeight: scaleSize(22),
            fontWeight: '600',
          }}>
          作品详情
        </Text>
      </View>

      <View style={{ flex: 1, paddingHorizontal: scaleSize(14), alignItems: 'center' }}>
        {detail?.previewUri ? (
          <Image
            source={{ uri: detail.previewUri }}
            style={{
              width: imageWidth,
              height: imageHeight,
            }}
            resizeMode="contain"
          />
        ) : (
          <View
            style={{
              width: imageWidth,
              height: imageHeight,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text style={{ color: '#999999', fontSize: scaleSize(14), lineHeight: scaleSize(20) }}>
              暂无预览图
            </Text>
          </View>
        )}

        <View
          style={{
            width: '100%',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: scaleSize(10),
            paddingBottom: scaleSize(16) + insets.bottom,
          }}>
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              color: '#2D2D2D',
              fontSize: scaleSize(12),
              lineHeight: scaleSize(17),
            }}>
             {detail?.modelLabel}    {detail?.craftLabel} {detail?.materialLabel}
          </Text>
          <Pressable
            style={{
              marginLeft: scaleSize(12),
              width: scaleSize(22),
              height: scaleSize(22),
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <ShareIcon size={scaleSize(18)} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}
