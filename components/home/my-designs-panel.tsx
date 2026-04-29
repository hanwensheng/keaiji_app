import { useRef } from 'react';
import type { GestureResponderEvent, ImageSourcePropType } from 'react-native';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { AppleLogo } from '@/components/select/selection-page-shell';
import { useDesignScale } from '@/hooks/use-design-scale';

const MY_DESIGNS_PLACEHOLDER_IMAGE = require('@/assets/images/default-phone.png');

/**
 * “我的设计”列表页中的单个设计卡片数据。
 */
export type MyDesignCardItem = {
  /** 草稿 ID。 */
  draftId: string;
  /** 手机品牌。 */
  brandName?: string;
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
  /** 只读设计（例如远端历史记录），不支持复制/长按删除。 */
  readOnly?: boolean;
};

type MyDesignsPanelProps = {
  /** 设计卡片集合。 */
  items: MyDesignCardItem[];
  /** 点击卡片时触发。 */
  onPressItem?: (draftId: string) => void;
  /** 长按卡片时触发删除。 */
  onLongPressItem?: (draftId: string) => void;
  /** 点击复制 icon 时触发。 */
  onDuplicateItem?: (draftId: string) => void;
};

/**
 * 华为品牌小图标。
 * 这里只用于“我的设计”卡片与详情页的品牌提示。
 */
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

/**
 * 根据品牌渲染设计卡片上的品牌图标。
 */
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

/**
 * 小复制图标。
 * 设计稿里型号右侧有一个很小的辅助图标，这里用双层方块还原其视觉存在感。
 */
function DuplicateIcon({ scaleSize }: { scaleSize: (value: number) => number }) {
  return (
    <Svg width={scaleSize(12)} height={scaleSize(12)} viewBox="0 0 12 12" fill="none">
      <Path
        d="M4.5 3H8.2C8.64 3 9 3.36 9 3.8V7.5"
        stroke="#222222"
        strokeWidth={1}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M3.8 4H7.2C7.64 4 8 4.36 8 4.8V8.2C8 8.64 7.64 9 7.2 9H3.8C3.36 9 3 8.64 3 8.2V4.8C3 4.36 3.36 4 3.8 4Z"
        stroke="#222222"
        strokeWidth={1}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * 将草稿更新时间格式化为首页设计稿里使用的日期时间展示。
 */
function formatDraftUpdatedAt(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  const pad = (input: number) => input.toString().padStart(2, '0');

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * 组合卡片下方的效果/材质摘要。
 */
function buildDesignMeta(item: MyDesignCardItem) {
  const detailParts = [item.effectLabel, item.materialVariantLabel ?? item.materialLabel].filter(
    Boolean
  );

  return detailParts.length > 0 ? detailParts.join('  ') : '未完成设计配置';
}

/**
 * 单个设计卡片。
 */
function MyDesignCard({
  item,
  onPress,
  onLongPress,
  onDuplicate,
}: {
  item: MyDesignCardItem;
  onPress?: (draftId: string) => void;
  onLongPress?: (draftId: string) => void;
  onDuplicate?: (draftId: string) => void;
}) {
  const { scaleSize } = useDesignScale();
  const hasTriggeredLongPressRef = useRef(false);
  const previewSource: ImageSourcePropType = item.previewUri
    ? { uri: item.previewUri }
    : MY_DESIGNS_PLACEHOLDER_IMAGE;

  /**
   * 复制 icon 单独消费点击事件，避免冒泡到整张卡片的详情跳转。
   */
  const handlePressDuplicate = (event: GestureResponderEvent) => {
    event.stopPropagation?.();
    onDuplicate?.(item.draftId);
  };

  return (
    <Pressable
      delayLongPress={280}
      onLongPress={() => {
        if (item.readOnly) {
          return;
        }

        hasTriggeredLongPressRef.current = true;
        onLongPress?.(item.draftId);
      }}
      onPress={() => {
        if (hasTriggeredLongPressRef.current) {
          hasTriggeredLongPressRef.current = false;
          return;
        }

        onPress?.(item.draftId);
      }}
      style={{
        width: scaleSize(160),
        minHeight: scaleSize(264),
        borderRadius: scaleSize(16),
        backgroundColor: '#F7F7F7',
        paddingHorizontal: scaleSize(20),
        paddingTop: scaleSize(20),
        paddingBottom: scaleSize(18),
        shadowColor: '#000000',
        shadowOpacity: 0.05,
        shadowRadius: scaleSize(10),
        shadowOffset: { width: 0, height: scaleSize(2) },
        elevation: 2,
      }}>
      <Image
        source={previewSource}
        resizeMode="cover"
        style={{
          width: scaleSize(82),
          height: scaleSize(160),
          alignSelf: 'center',
          borderRadius: scaleSize(14),
          backgroundColor: '#ECECEC',
        }}
      />

      <View
        style={{
          marginTop: scaleSize(14),
          alignItems: 'center',
          gap: scaleSize(8),
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSize(4) }}>
          <BrandMark brandName={item.brandName} scaleSize={scaleSize} />
          <Text
            numberOfLines={1}
            style={{
              color: '#4B4B4B',
              fontSize: scaleSize(11),
              lineHeight: scaleSize(11),
              fontWeight: '400',
            }}>
            {item.compactLabel}
          </Text>
          {!item.readOnly ? (
            <Pressable
              hitSlop={8}
              onPress={handlePressDuplicate}
              style={{
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <DuplicateIcon scaleSize={scaleSize} />
            </Pressable>
          ) : null}
        </View>

        <Text
          numberOfLines={1}
          style={{
            color: '#4B4B4B',
            fontSize: scaleSize(11),
            lineHeight: scaleSize(15),
            fontWeight: '400',
            textAlign: 'center',
          }}>
          {buildDesignMeta(item)}
        </Text>

        <Text
          style={{
            color: '#999999',
            fontSize: scaleSize(11),
            lineHeight: scaleSize(15),
            fontWeight: '400',
          }}>
          {formatDraftUpdatedAt(item.updatedAt)}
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
  const { scaleSize } = useDesignScale();

  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: scaleSize(40),
      }}>
      <View
        style={{
          width: scaleSize(132),
          height: scaleSize(132),
          borderRadius: scaleSize(36),
          backgroundColor: '#F7F7F7',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <View
          style={{
            width: scaleSize(66),
            height: scaleSize(108),
            borderRadius: scaleSize(20),
            borderWidth: scaleSize(2),
            borderColor: '#D6D6D6',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <View
            style={{
              width: scaleSize(38),
              height: scaleSize(38),
              borderRadius: scaleSize(12),
              borderWidth: scaleSize(1.5),
              borderColor: '#D6D6D6',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <View
              style={{
                width: scaleSize(16),
                height: scaleSize(2),
                borderRadius: 999,
                backgroundColor: '#B8B8B8',
              }}
            />
            <View
              style={{
                position: 'absolute',
                width: scaleSize(16),
                height: scaleSize(2),
                borderRadius: 999,
                backgroundColor: '#B8B8B8',
                transform: [{ rotate: '90deg' }],
              }}
            />
          </View>
        </View>
      </View>

      <Text
        style={{
          marginTop: scaleSize(22),
          color: '#222222',
          fontSize: scaleSize(16),
          lineHeight: scaleSize(20),
          fontWeight: '500',
        }}>
        还没有设计作品
      </Text>

      <Text
        style={{
          marginTop: scaleSize(8),
          color: '#999999',
          fontSize: scaleSize(13),
          lineHeight: scaleSize(20),
          fontWeight: '400',
          textAlign: 'center',
        }}>
        先去挑一款手机型号，开始你的第一张手机壳设计吧
      </Text>
    </View>
  );
}

/**
 * 首页“我的设计”页签内容。
 */
export function MyDesignsPanel({
  items,
  onPressItem,
  onLongPressItem,
  onDuplicateItem,
}: MyDesignsPanelProps) {
  const { scaleSize } = useDesignScale();

  if (items.length === 0) {
    return <MyDesignsEmptyState />;
  }

  return (
    <ScrollView
      bounces={false}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{
        paddingHorizontal: scaleSize(20),
        paddingTop: scaleSize(24),
        paddingBottom: scaleSize(28),
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        rowGap: scaleSize(12),
      }}>
      {items.map((item) => (
        <MyDesignCard
          key={item.draftId}
          item={item}
          onPress={onPressItem}
          onLongPress={onLongPressItem}
          onDuplicate={onDuplicateItem}
        />
      ))}
    </ScrollView>
  );
}
