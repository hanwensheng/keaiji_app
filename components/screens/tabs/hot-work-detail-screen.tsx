import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image, Pressable, Text, View } from 'react-native';
import { useEffect, useMemo, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { getHotWorkDetailById, type HotWorkItem } from '@/features/hot-works/data';
import { useDesignScale } from '@/hooks/use-design-scale';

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

export function HotWorkDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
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

  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const title = Array.isArray(params.title) ? params.title[0] : params.title;
  const brandName = Array.isArray(params.brandName) ? params.brandName[0] : params.brandName;
  const modelLabel = Array.isArray(params.modelLabel) ? params.modelLabel[0] : params.modelLabel;
  const craftLabel = Array.isArray(params.craftLabel) ? params.craftLabel[0] : params.craftLabel;
  const materialLabel = Array.isArray(params.materialLabel) ? params.materialLabel[0] : params.materialLabel;
  const heatLabel = Array.isArray(params.heatLabel) ? params.heatLabel[0] : params.heatLabel;
  const previewUri = Array.isArray(params.previewUri) ? params.previewUri[0] : params.previewUri;
  const fallbackDetail = useMemo<HotWorkItem | undefined>(() => {
    if (!id && !title) {
      return undefined;
    }

    return {
      id: id || 'hot-work-detail',
      title: title || '作品详情',
      categories: heatLabel ? [heatLabel] : [],
      brandName: brandName || undefined,
      modelLabel: modelLabel || '机型未填写',
      craftLabel: craftLabel || '热门设计',
      materialLabel: materialLabel || '手机壳',
      heatLabel: heatLabel || '热门推荐',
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
      </View>

      <View style={{ flex: 1, paddingHorizontal: scaleSize(20) }}>
        {detail?.previewUri ? (
          <Image
            source={{ uri: detail.previewUri }}
            style={{
              width: '100%',
              height: scaleSize(320),
              borderRadius: scaleSize(20),
              backgroundColor: '#F3F3F3',
            }}
            resizeMode="cover"
          />
        ) : (
          <View
            style={{
              width: '100%',
              height: scaleSize(320),
              borderRadius: scaleSize(20),
              backgroundColor: '#F3F3F3',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text style={{ color: '#999999', fontSize: scaleSize(14), lineHeight: scaleSize(20) }}>
              暂无预览图
            </Text>
          </View>
        )}

        <Text
          style={{
            marginTop: scaleSize(20),
            color: '#222222',
            fontSize: scaleSize(22),
            lineHeight: scaleSize(30),
            fontWeight: '700',
          }}>
          {detail?.title || '作品详情'}
        </Text>

        <Text
          style={{
            marginTop: scaleSize(10),
            color: '#666666',
            fontSize: scaleSize(14),
            lineHeight: scaleSize(20),
          }}>
          {detail?.brandName ? `${detail.brandName} · ` : ''}
          {detail?.modelLabel || '机型未填写'}
        </Text>

        <View style={{ marginTop: scaleSize(18), gap: scaleSize(8) }}>
          <Text style={{ color: '#444444', fontSize: scaleSize(14), lineHeight: scaleSize(20) }}>
            工艺：{detail?.craftLabel || '热门设计'}
          </Text>
          <Text style={{ color: '#444444', fontSize: scaleSize(14), lineHeight: scaleSize(20) }}>
            材质：{detail?.materialLabel || '手机壳'}
          </Text>
          <Text style={{ color: '#444444', fontSize: scaleSize(14), lineHeight: scaleSize(20) }}>
            标签：{detail?.heatLabel || '热门推荐'}
          </Text>
        </View>
      </View>
    </View>
  );
}
