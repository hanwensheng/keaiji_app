import { useRef } from 'react';
import type { ImageSourcePropType } from 'react-native';
import { Image, Pressable, RefreshControl, ScrollView, Text, useWindowDimensions, View } from 'react-native';

import { useDesignScale } from '@/hooks/use-design-scale';

const MY_DESIGNS_PLACEHOLDER_IMAGE = require('@/assets/images/default-phone.png');

/**
 * “我的设计”列表页中的单个设计卡片数据。
 */
export type MyDesignCardItem = {
  /** 远端“我的设计”主键。 */
  designId: string;
  /** 手机品牌。 */
  brandName?: string;
  /** 手机品牌接口返回的 logo。 */
  brandLogoUri?: string;
  /** 手机型号全称。 */
  modelName: string;
  /** 首页顶部使用的紧凑标签。 */
  compactLabel: string;
  /** 效果文案。 */
  effectLabel?: string;
  /** 材质文案。 */
  materialLabel?: string;
  /** 材质规格文案。 */
  materialVariantLabel?: string;
  /** 最近更新时间。 */
  updatedAt: string;
  /** 优先展示的预览图。 */
  previewUri?: string;
};

type MyDesignsPanelProps = {
  /** 设计卡片集合。 */
  items: MyDesignCardItem[];
  /** 点击卡片时触发。 */
  onPressItem?: (designId: string) => void;
  /** 长按卡片时触发删除。 */
  onLongPressItem?: (designId: string) => void;
  errorMessage?: string | null;
  onRetry?: () => void;
  refreshing?: boolean;
  onRefresh?: () => void;
};

function BrandMark({
  brandLogoUri,
  scaleSize,
}: {
  brandLogoUri?: string;
  scaleSize: (value: number) => number;
}) {
  const normalizedBrandLogoUri = brandLogoUri?.trim();

  if (normalizedBrandLogoUri) {
    return (
      <Image
        source={{ uri: normalizedBrandLogoUri }}
        resizeMode="contain"
        style={{
          width: scaleSize(12),
          height: scaleSize(12),
        }}
      />
    );
  }

  return null;
}

/**
 * 单个设计卡片。
 */
function MyDesignCard({
  item,
  cardWidth,
  onPress,
  onLongPress,
}: {
  item: MyDesignCardItem;
  cardWidth: number;
  onPress?: (designId: string) => void;
  onLongPress?: (designId: string) => void;
}) {
  const { scaleSize } = useDesignScale();
  const hasTriggeredLongPressRef = useRef(false);
  const previewSource: ImageSourcePropType = item.previewUri
    ? { uri: item.previewUri }
    : MY_DESIGNS_PLACEHOLDER_IMAGE;

  return (
    <Pressable
      delayLongPress={280}
      onLongPress={() => {
        hasTriggeredLongPressRef.current = true;
        onLongPress?.(item.designId);
      }}
      onPress={() => {
        if (hasTriggeredLongPressRef.current) {
          hasTriggeredLongPressRef.current = false;
          return;
        }

        onPress?.(item.designId);
      }}
      style={{
        width: cardWidth,
        height: scaleSize(264),
        borderRadius: scaleSize(16),
        backgroundColor: '#F7F7F7',
        paddingHorizontal: scaleSize(10),
        paddingTop: scaleSize(20),
      }}>
      <View
        style={{
          width: '100%',
          height: scaleSize(160),
          alignSelf: 'center',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Image
          source={previewSource}
          resizeMode="contain"
          style={{
            width: scaleSize(82),
            height: scaleSize(160),
          }}
        />
      </View>

      <View
        style={{
          marginTop: scaleSize(11),
          alignItems: 'center',
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSize(3) }}>
          <BrandMark
            brandLogoUri={item.brandLogoUri}
            scaleSize={scaleSize}
          />
          <Text
            numberOfLines={1}
            style={{
              color: '#222222',
              fontSize: scaleSize(12),
              fontWeight: '400',
            }}>
            {item.modelName}
          </Text>
        </View>

        <Text
          numberOfLines={1}
          style={{
            marginTop: scaleSize(3),
            color: '#222222',
            fontSize: scaleSize(13),
            fontWeight: '400',
            textAlign: 'center',
          }}>
          {item.effectLabel ?? '双层圆高级立体'}
        </Text>

        <Text
          numberOfLines={1}
          style={{
            marginTop: scaleSize(1),
            color: '#222222',
            fontSize: scaleSize(13),
            fontWeight: '400',
            textAlign: 'center',
          }}>
          {item.materialVariantLabel ?? item.materialLabel ?? '素肌壳质感高级'}
        </Text>
      </View>
    </Pressable>
  );
}

/**
 * “我的设计”空状态。
 * 开始面板仍会覆盖在最上层，但首页本体也需要有自己的空内容承接。
 */
function MyDesignsEmptyState() {
  return null;
  // return (
  //   <View
  //     style={{
  //       flex: 1,
  //       alignItems: 'center',
  //       justifyContent: 'center',
  //       paddingHorizontal: scaleSize(40),
  //     }}>
  //     <View
  //       style={{
  //         width: scaleSize(132),
  //         height: scaleSize(132),
  //         borderRadius: scaleSize(36),
  //         backgroundColor: '#F7F7F7',
  //         alignItems: 'center',
  //         justifyContent: 'center',
  //       }}>
  //       <View
  //         style={{
  //           width: scaleSize(66),
  //           height: scaleSize(108),
  //           borderRadius: scaleSize(20),
  //           borderWidth: scaleSize(2),
  //           borderColor: '#D6D6D6',
  //           alignItems: 'center',
  //           justifyContent: 'center',
  //         }}>
  //         <View
  //           style={{
  //             width: scaleSize(38),
  //             height: scaleSize(38),
  //             borderRadius: scaleSize(12),
  //             borderWidth: scaleSize(1.5),
  //             borderColor: '#D6D6D6',
  //             alignItems: 'center',
  //             justifyContent: 'center',
  //           }}>
  //           <View
  //             style={{
  //               width: scaleSize(16),
  //               height: scaleSize(2),
  //               borderRadius: 999,
  //               backgroundColor: '#B8B8B8',
  //             }}
  //           />
  //           <View
  //             style={{
  //               position: 'absolute',
  //               width: scaleSize(16),
  //               height: scaleSize(2),
  //               borderRadius: 999,
  //               backgroundColor: '#B8B8B8',
  //               transform: [{ rotate: '90deg' }],
  //             }}
  //           />
  //         </View>
  //       </View>
  //     </View>

  //     <Text
  //       style={{
  //         marginTop: scaleSize(22),
  //         color: '#222222',
  //         fontSize: scaleSize(16),
  //         fontWeight: '500',
  //       }}>
  //       还没有设计作品
  //     </Text>

  //     <Text
  //       style={{
  //         marginTop: scaleSize(8),
  //         color: '#999999',
  //         fontSize: scaleSize(13),
  //         fontWeight: '400',
  //         textAlign: 'center',
  //       }}>
  //       先去挑一款手机型号，开始你的第一张手机壳设计吧
  //     </Text>
  //   </View>
  // );
}

/**
 * 首页“我的设计”页签内容。
 */
export function MyDesignsPanel({
  items,
  onPressItem,
  onLongPressItem,
  errorMessage,
  onRetry,
  refreshing = false,
  onRefresh,
}: MyDesignsPanelProps) {
  const { scaleSize } = useDesignScale();
  const { width } = useWindowDimensions();
  const horizontalPadding = scaleSize(20);
  const columnGap = scaleSize(15);
  const cardWidth = (width - horizontalPadding * 2 - columnGap) / 2;

  return (
    <ScrollView
      bounces
      alwaysBounceVertical
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor="#222222"
          colors={['#222222']}
          title={refreshing ? '正在更新' : undefined}
          titleColor="#777777"
        />
      }
      contentContainerStyle={{
        flexGrow: 1,
        paddingHorizontal: horizontalPadding,
        paddingTop: scaleSize(24),
        paddingBottom: scaleSize(118),
      }}>
      {items.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: columnGap, rowGap: scaleSize(14) }}>
          {items.map((item) => (
            <MyDesignCard
              key={item.designId}
              item={item}
              cardWidth={cardWidth}
              onPress={onPressItem}
              onLongPress={onLongPressItem}
            />
          ))}
        </View>
      ) : errorMessage ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: scaleSize(32) }}>
          <Text style={{ color: '#777777', fontSize: scaleSize(14), textAlign: 'center' }}>{errorMessage}</Text>
          <Pressable onPress={onRetry} style={{ marginTop: scaleSize(14), paddingHorizontal: scaleSize(18), paddingVertical: scaleSize(9), borderRadius: scaleSize(18), backgroundColor: '#222222' }}>
            <Text style={{ color: '#FFFFFF', fontSize: scaleSize(13) }}>重新加载</Text>
          </Pressable>
        </View>
      ) : (
        <MyDesignsEmptyState />
      )}
    </ScrollView>
  );
}
