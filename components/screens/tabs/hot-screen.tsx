import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDesignScale } from '@/hooks/use-design-scale';
import { listHotWorkCategories, listHotWorkItems, type HotWorkCategory, type HotWorkItem } from '@/features/hot-works/data';

const HOT_TOP_GAP = 8;
const HOT_TAB_HEIGHT = 48;

export function HotWorksScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
  const shellTopBase = insets.top + scaleSize(HOT_TOP_GAP);
  const topPanelHeight = shellTopBase + scaleSize(HOT_TAB_HEIGHT);
  const [categories, setCategories] = useState<HotWorkCategory[]>([]);
  const [selectedTagId, setSelectedTagId] = useState<string | undefined>(undefined);
  const [items, setItems] = useState<HotWorkItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);

    try {
      const nextCategories = await listHotWorkCategories();
      setCategories(nextCategories);
      const nextSelectedTagId = selectedTagId ?? nextCategories[0]?.id;
      setSelectedTagId(nextSelectedTagId);
      const nextItems = await listHotWorkItems(nextSelectedTagId);
      setItems(nextItems);
    } finally {
      setLoading(false);
    }
  }, [selectedTagId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeTagId = selectedTagId ?? categories[0]?.id;

  const visibleItems = useMemo(() => items, [items]);

  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          height: topPanelHeight,
          backgroundColor: '#FFFFFF',
          zIndex: 2,
        }}
      />

      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: shellTopBase,
          height: scaleSize(HOT_TAB_HEIGHT),
          paddingHorizontal: scaleSize(20),
          justifyContent: 'center',
          zIndex: 3,
        }}>
        <Text
          style={{
            color: '#15171E',
            fontSize: scaleSize(18),
            lineHeight: scaleSize(24),
            fontWeight: '600',
          }}>
          热门作品
        </Text>
      </View>

      <View style={{ flex: 1, paddingTop: topPanelHeight }}>
        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: scaleSize(20),
            paddingBottom: scaleSize(24) + insets.bottom,
          }}>
          <ScrollView
            horizontal
            bounces={false}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingVertical: scaleSize(14), gap: scaleSize(10) }}>
            <Pressable
              onPress={() => {
                setSelectedTagId(undefined);
                void listHotWorkItems().then(setItems);
              }}
              style={{
                paddingHorizontal: scaleSize(14),
                height: scaleSize(32),
                borderRadius: scaleSize(16),
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: !activeTagId ? '#222222' : '#F2F2F2',
              }}>
              <Text
                style={{
                  color: !activeTagId ? '#FFFFFF' : '#444444',
                  fontSize: scaleSize(13),
                  lineHeight: scaleSize(18),
                }}>
                全部
              </Text>
            </Pressable>

            {categories.map((item) => {
              const selected = item.id === activeTagId;

              return (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    setSelectedTagId(item.id);
                    void listHotWorkItems(item.id).then(setItems);
                  }}
                  style={{
                    paddingHorizontal: scaleSize(14),
                    height: scaleSize(32),
                    borderRadius: scaleSize(16),
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: selected ? '#222222' : '#F2F2F2',
                  }}>
                  <Text
                    style={{
                      color: selected ? '#FFFFFF' : '#444444',
                      fontSize: scaleSize(13),
                      lineHeight: scaleSize(18),
                    }}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={{ gap: scaleSize(14) }}>
            {visibleItems.map((item) => (
              <Pressable
                key={item.id}
                onPress={() =>
                  router.push({
                    pathname: '/hot-work-detail',
                    params: {
                      id: item.id,
                      title: item.title,
                      brandName: item.brandName ?? '',
                      modelLabel: item.modelLabel,
                      craftLabel: item.craftLabel,
                      materialLabel: item.materialLabel,
                      heatLabel: item.heatLabel,
                      previewUri: item.previewUri ?? '',
                    },
                  })
                }
                style={{
                  borderRadius: scaleSize(20),
                  backgroundColor: '#FAFAFA',
                  overflow: 'hidden',
                }}>
                {item.previewUri ? (
                  <Image
                    source={{ uri: item.previewUri }}
                    style={{
                      width: '100%',
                      height: scaleSize(210),
                      backgroundColor: '#F3F3F3',
                    }}
                    resizeMode="cover"
                  />
                ) : (
                  <View
                    style={{
                      width: '100%',
                      height: scaleSize(210),
                      backgroundColor: '#F3F3F3',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <Text
                      style={{
                        color: '#999999',
                        fontSize: scaleSize(14),
                        lineHeight: scaleSize(20),
                      }}>
                      暂无预览图
                    </Text>
                  </View>
                )}

                <View style={{ padding: scaleSize(16) }}>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: '#222222',
                      fontSize: scaleSize(16),
                      lineHeight: scaleSize(22),
                      fontWeight: '600',
                    }}>
                    {item.title}
                  </Text>
                  <Text
                    numberOfLines={2}
                    style={{
                      marginTop: scaleSize(6),
                      color: '#666666',
                      fontSize: scaleSize(13),
                      lineHeight: scaleSize(18),
                    }}>
                    {item.brandName ? `${item.brandName} · ` : ''}
                    {item.modelLabel} · {item.craftLabel} · {item.materialLabel}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>

          {!loading && visibleItems.length === 0 ? (
            <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: scaleSize(40) }}>
              <Text style={{ color: '#999999', fontSize: scaleSize(14), lineHeight: scaleSize(20) }}>
                暂无作品数据
              </Text>
            </View>
          ) : null}
        </ScrollView>
      </View>
    </View>
  );
}
