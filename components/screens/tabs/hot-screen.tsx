import { useMemo, useState } from 'react';
import { FlatList, Image, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Ellipse, Path } from 'react-native-svg';

import { AppleLogo } from '@/components/select/selection-page-shell';
import {
  HOT_WORK_CATEGORIES,
  HOT_WORK_ITEMS,
  type HotWorkCategory,
  type HotWorkItem,
} from '@/features/hot-works/data';
import { useDesignScale } from '@/hooks/use-design-scale';

const HOT_TOP_GAP = 8;
const HOT_TAB_HEIGHT = 48;
const HOT_CONTENT_TOP_PADDING = 12;

function EyeIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 12 12" fill="none">
      <Path
        d="M1.3 6C2.2 4.3 3.9 3.2 6 3.2C8.1 3.2 9.8 4.3 10.7 6C9.8 7.7 8.1 8.8 6 8.8C3.9 8.8 2.2 7.7 1.3 6Z"
        stroke="#999999"
        strokeWidth={0.9}
        strokeLinejoin="round"
      />
      <Ellipse cx="6" cy="6" rx="1.35" ry="1.35" fill="#999999" />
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

function BrandMark({
  brandName,
  scaleSize,
}: {
  brandName?: string;
  scaleSize: (value: number) => number;
}) {
  const normalizedBrand = brandName?.trim().toLowerCase();

  if (normalizedBrand?.includes('华为') || normalizedBrand?.includes('huawei')) {
    return <HuaweiMark size={scaleSize(12)} color="#222222" />;
  }

  return <AppleLogo size={scaleSize(12)} color="#222222" />;
}

function CategoryTab({
  label,
  active,
  scaleSize,
  onPress,
}: {
  label: HotWorkCategory;
  active: boolean;
  scaleSize: (value: number) => number;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        alignItems: 'center',
        paddingBottom: scaleSize(6),
      }}>
      <Text
        style={{
          color: active ? '#15171E' : '#666666',
          fontSize: scaleSize(16),
          lineHeight: scaleSize(20),
          fontWeight: active ? '600' : '400',
        }}>
        {label}
      </Text>

      <View
        style={{
          marginTop: scaleSize(8),
          width: active ? scaleSize(22) : 0,
          height: scaleSize(2),
          borderRadius: 999,
          backgroundColor: active ? '#15171E' : 'transparent',
        }}
      />
    </Pressable>
  );
}

function HotWorkCard({
  item,
  onPress,
}: {
  item: HotWorkItem;
  onPress: (workId: string) => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      onPress={() => onPress(item.id)}
      style={{
        width: scaleSize(160),
        minHeight: scaleSize(244),
        borderRadius: scaleSize(16),
        backgroundColor: '#F7F7F7',
        paddingHorizontal: scaleSize(20),
        paddingTop: scaleSize(20),
        paddingBottom: scaleSize(16),
        marginBottom: scaleSize(12),
      }}>
      <Image
        source={item.previewSource}
        resizeMode="contain"
        style={{
          width: scaleSize(82),
          height: scaleSize(160),
          alignSelf: 'center',
        }}
      />

      <View
        style={{
          marginTop: scaleSize(14),
          gap: scaleSize(8),
        }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSize(4) }}>
            <BrandMark brandName={item.brandName} scaleSize={scaleSize} />
            <Text
              style={{
                color: '#4B4B4B',
                fontSize: scaleSize(11),
                lineHeight: scaleSize(12),
                fontWeight: '400',
              }}>
              {item.modelLabel}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSize(3) }}>
            <EyeIcon size={scaleSize(12)} />
            <Text
              style={{
                color: '#999999',
                fontSize: scaleSize(11),
                lineHeight: scaleSize(12),
                fontWeight: '400',
              }}>
              {item.heatLabel}
            </Text>
          </View>
        </View>

        <Text
          numberOfLines={1}
          style={{
            color: '#4B4B4B',
            fontSize: scaleSize(11),
            lineHeight: scaleSize(15),
            fontWeight: '400',
          }}>
          {item.craftLabel}  {item.materialLabel}
        </Text>
      </View>
    </Pressable>
  );
}

export function HotWorksScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
  const [activeCategory, setActiveCategory] = useState<HotWorkCategory>('热门');
  const shellTopBase = insets.top + scaleSize(HOT_TOP_GAP);
  const topPanelHeight = shellTopBase + scaleSize(HOT_TAB_HEIGHT);

  const filteredItems = useMemo(() => {
    if (activeCategory === '热门') {
      return HOT_WORK_ITEMS;
    }

    return HOT_WORK_ITEMS.filter((item) => item.categories.includes(activeCategory));
  }, [activeCategory]);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: '#FFFFFF',
      }}>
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
          flexDirection: 'row',
          alignItems: 'flex-end',
          paddingHorizontal: scaleSize(20),
          gap: scaleSize(28),
          zIndex: 3,
        }}>
        {HOT_WORK_CATEGORIES.map((category) => (
          <CategoryTab
            key={category}
            label={category}
            active={category === activeCategory}
            scaleSize={scaleSize}
            onPress={() => setActiveCategory(category)}
          />
        ))}
      </View>

      <FlatList
        data={filteredItems}
        keyExtractor={(item) => item.id}
        numColumns={2}
        style={{
          flex: 1,
          marginTop: topPanelHeight,
        }}
        columnWrapperStyle={{
          justifyContent: 'space-between',
          paddingHorizontal: scaleSize(20),
        }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: scaleSize(HOT_CONTENT_TOP_PADDING),
          paddingBottom: scaleSize(28),
        }}
        renderItem={({ item }) => (
          <HotWorkCard
            item={item}
            onPress={(workId) => {
              router.push({
                pathname: '/hot-work-detail',
                params: {
                  workId,
                },
              });
            }}
          />
        )}
      />
    </View>
  );
}
