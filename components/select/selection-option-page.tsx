import { useEffect, useState } from 'react';
import type { ImageSourcePropType } from 'react-native';
import { Image, Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDesignScale } from '@/hooks/use-design-scale';

/**
 * 选择页底部选项的数据结构。
 */
export type SelectionOption = {
  /** 选项唯一标识。 */
  key: string;
  /** 选项主标题。 */
  title: string;
  /** 选项说明文案。 */
  subtitle: string;
  /** 预览图资源。 */
  image: ImageSourcePropType;
};

/**
 * 选择页二级规格项的数据结构。
 */
export type SelectionSecondaryOption = {
  /** 规格唯一标识。 */
  key: string;
  /** 规格展示文案。 */
  title: string;
};

/**
 * 通用选择页组件属性。
 */
type SelectionOptionPageProps = {
  /** 页面标题。 */
  title: string;
  /** 顶部副标题文案，未提供时不显示。 */
  deviceLabel?: string;
  /** 当前选项列表。 */
  options: SelectionOption[];
  /** 当前选中的选项 key。 */
  selectedKey: string;
  /** 点击切换选项时触发。 */
  onSelect: (key: string) => void;
  /** 点击返回时触发。 */
  onBack: () => void;
  /** 点击确认按钮时触发。 */
  onConfirm: () => void;
  /** 是否为 tab 页面，tab 页面不额外叠加底部安全区。 */
  hasTabBar?: boolean;
  /** 底部二级规格列表。 */
  secondaryOptions?: SelectionSecondaryOption[];
  /** 当前选中的二级规格。 */
  selectedSecondaryKey?: string;
  /** 点击二级规格时触发。 */
  onSelectSecondary?: (key: string) => void;
  /** 确认按钮文案。 */
  confirmLabel?: string;
};

/**
 * 选择页顶部返回按钮。
 */
function BackButton({ size, onPress }: { size: number; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={12}
      onPress={onPress}
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M15.5 4L8 12L15.5 20"
          stroke="#15171E"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Pressable>
  );
}

/**
 * 预览区左右切换按钮。
 */
function CarouselArrow({
  direction,
  size,
  onPress,
}: {
  direction: 'left' | 'right';
  size: number;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={12}
      onPress={onPress}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#15171E',
        shadowOpacity: 0.08,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 8 },
        elevation: 3,
      }}>
      <Svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        style={{ transform: [{ scaleX: direction === 'left' ? 1 : -1 }] }}>
        <Path
          d="M20.5 11L14 18L20.5 25"
          stroke="#222222"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Pressable>
  );
}

/**
 * 当前选中态的小勾选徽标。
 */
function CheckBadge({ size }: { size: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: '#222222',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Svg width={size * 0.6} height={size * 0.6} viewBox="0 0 12 12" fill="none">
        <Path
          d="M2.2 6.2L4.6 8.6L9.8 3.4"
          stroke="#FFFFFF"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

/**
 * 顶部带曲线拼接效果的大切换 tab。
 */
function CurvedTabs({
  options,
  selectedKey,
  scaleSize,
  onSelect,
}: {
  options: SelectionOption[];
  selectedKey: string;
  scaleSize: (size: number) => number;
  onSelect: (key: string) => void;
}) {
  const tabs = options.slice(0, 2);
  const activeIndex = Math.max(
    0,
    tabs.findIndex((item) => item.key === selectedKey)
  );
  const activeOnLeft = activeIndex !== 1;
  const leftWidth = '57.6%';
  const rightWidth = '42.4%';

  /**
   * 选中的白色曲线 tab 路径直接来自 Figma 导出稿，使用本地坐标后统一缩放。
   */
  const selectedTabPath =
    'M0 24C0 10.7452 10.7452 0 24 0H167.092C178.183 0 187.781 7.618 191.358 18.117C196.704 33.806 205.604 54 216 54C211 54 0 54 0 54V24Z';

  /**
   * 顶部灰色底板相对选中项下沉 4px，也是导出稿里的真实结构。
   */
  const backgroundPath =
    'M0 28C0 14.7452 10.7452 4 24 4H351C364.255 4 375 14.7452 375 28V54H0V28Z';

  return (
    <View style={{ height: scaleSize(54) }}>
      <Svg
        pointerEvents="none"
        width="100%"
        height={scaleSize(54)}
        viewBox="0 0 375 54"
        fill="none"
        style={{ position: 'absolute', left: 0, top: 0 }}>
        <Path d={backgroundPath} fill="#EDEDED" />
        <Path
          d={selectedTabPath}
          fill="#FFFFFF"
          transform={activeOnLeft ? undefined : 'translate(375 0) scale(-1 1)'}
        />
      </Svg>

      <View
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          flexDirection: 'row',
        }}>
        <Pressable
          onPress={() => tabs[0] && onSelect(tabs[0].key)}
          style={{
            width: activeOnLeft ? leftWidth : rightWidth,
            marginTop: activeOnLeft ? 0 : scaleSize(4),
            height: activeOnLeft ? scaleSize(54) : scaleSize(50),
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text
              style={{
                fontSize: scaleSize(16),
                lineHeight: scaleSize(22),
                fontWeight: activeOnLeft ? '700' : '500',
                color: activeOnLeft ? '#222222' : '#999999',
              }}>
              {tabs[0]?.title}
            </Text>
            {activeOnLeft ? (
              <View style={{ marginLeft: scaleSize(6) }}>
                <CheckBadge size={scaleSize(16)} />
              </View>
            ) : null}
          </View>
        </Pressable>

        <Pressable
          onPress={() => tabs[1] && onSelect(tabs[1].key)}
          style={{
            width: activeOnLeft ? rightWidth : leftWidth,
            marginTop: activeOnLeft ? scaleSize(4) : 0,
            height: activeOnLeft ? scaleSize(50) : scaleSize(54),
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text
              style={{
                fontSize: scaleSize(16),
                lineHeight: scaleSize(22),
                fontWeight: activeOnLeft ? '500' : '700',
                color: activeOnLeft ? '#999999' : '#222222',
              }}>
              {tabs[1]?.title}
            </Text>
            {!activeOnLeft ? (
              <View style={{ marginLeft: scaleSize(6) }}>
                <CheckBadge size={scaleSize(16)} />
              </View>
            ) : null}
          </View>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * 二级规格胶囊按钮。
 */
function SecondaryChip({
  title,
  active,
  scaleSize,
  onPress,
}: {
  title: string;
  active: boolean;
  scaleSize: (size: number) => number;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: scaleSize(14),
        height: scaleSize(28),
        borderRadius: scaleSize(14),
        borderWidth: 1,
        borderColor: active ? '#222222' : '#E0E0E0',
        backgroundColor: active ? '#FFFFFF' : '#F7F7F7',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text
        style={{
          fontSize: scaleSize(12),
          lineHeight: scaleSize(16),
          color: active ? '#222222' : '#999999',
          fontWeight: active ? '600' : '400',
        }}>
        {title}
      </Text>
    </Pressable>
  );
}

/**
 * 获取当前选中项。
 */
function getSelectedOption(options: SelectionOption[], selectedKey: string) {
  return options.find((item) => item.key === selectedKey) ?? options[0];
}

/**
 * 获取轮播相邻选项。
 */
function getAdjacentOption(
  options: SelectionOption[],
  selectedKey: string,
  direction: 'left' | 'right'
) {
  const currentIndex = Math.max(
    0,
    options.findIndex((item) => item.key === selectedKey)
  );
  const offset = direction === 'left' ? -1 : 1;
  const nextIndex = (currentIndex + offset + options.length) % options.length;

  return options[nextIndex];
}

/**
 * 工艺/材质通用的整页选择界面。
 */
export function SelectionOptionPage({
  title,
  deviceLabel,
  options,
  selectedKey,
  onSelect,
  onBack,
  onConfirm,
  hasTabBar = false,
  secondaryOptions,
  selectedSecondaryKey,
  onSelectSecondary,
  confirmLabel = '确认选择',
}: SelectionOptionPageProps) {
  const { scaleSize } = useDesignScale();
  const insets = useSafeAreaInsets();
  const selectedOption = getSelectedOption(options, selectedKey);
  const bottomInset = hasTabBar ? 0 : insets.bottom;
  const bottomBarHeight = scaleSize(168) + bottomInset;
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);

  /**
   * 当选项变化时重置文案展开状态，避免切换后保持旧状态。
   */
  useEffect(() => {
    setDescriptionExpanded(false);
  }, [selectedKey]);

  return (
    <View style={{ flex: 1, backgroundColor: '#F7F7F7' }}>
      <View
        style={{
          paddingTop: insets.top,
          paddingHorizontal: scaleSize(12),
          paddingBottom: deviceLabel ? scaleSize(6) : 0,
        }}>
        {deviceLabel ? (
          <>
            <BackButton size={scaleSize(24)} onPress={onBack} />
            <View
              style={{
                marginLeft: scaleSize(8),
                paddingTop: scaleSize(10),
                minHeight: scaleSize(52),
                justifyContent: 'center',
              }}>
              <Text
                style={{
                  fontSize: scaleSize(18),
                  lineHeight: scaleSize(24),
                  fontWeight: '700',
                  color: '#15171E',
                }}>
                {title}
              </Text>
              <Text
                style={{
                  marginTop: scaleSize(2),
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(16),
                  color: '#999999',
                }}>
                {deviceLabel}
              </Text>
            </View>
          </>
        ) : (
          <View
            style={{
              height: scaleSize(44),
              position: 'relative',
              width: '100%',
            }}>
            <View
              style={{
                position: 'absolute',
                left: 0,
                top: scaleSize(10),
              }}>
              <BackButton size={scaleSize(24)} onPress={onBack} />
            </View>
            <Text
              style={{
                position: 'absolute',
                left: scaleSize(26),
                top: scaleSize(11),
                right: 0,
                color: '#222222',
                fontSize: scaleSize(16),
                lineHeight: scaleSize(22),
                fontWeight: '500',
              }}>
              {title}
            </Text>
          </View>
        )}
      </View>

      <View
        style={{
          flex: 1,
          paddingHorizontal: scaleSize(20),
          paddingBottom: scaleSize(12),
        }}>
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <View
            style={{
              width: scaleSize(260),
              height: scaleSize(470),
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Image
              source={selectedOption.image}
              resizeMode="contain"
              style={{
                width: scaleSize(220),
                height: scaleSize(450),
              }}
            />
          </View>

          <View
            style={{
              position: 'absolute',
              left: scaleSize(14),
              top: '50%',
              marginTop: scaleSize(-20),
            }}>
            <CarouselArrow
              direction="left"
              size={scaleSize(40)}
              onPress={() => onSelect(getAdjacentOption(options, selectedKey, 'left').key)}
            />
          </View>

          <View
            style={{
              position: 'absolute',
              right: scaleSize(14),
              top: '50%',
              marginTop: scaleSize(-20),
            }}>
            <CarouselArrow
              direction="right"
              size={scaleSize(40)}
              onPress={() => onSelect(getAdjacentOption(options, selectedKey, 'right').key)}
            />
          </View>
        </View>
      </View>

      <View
        style={{
          backgroundColor: '#EDEDED',
          borderTopLeftRadius: scaleSize(28),
          borderTopRightRadius: scaleSize(28),
          overflow: 'hidden',
          paddingBottom: bottomInset,
        }}>
        <CurvedTabs
          options={options}
          selectedKey={selectedKey}
          scaleSize={scaleSize}
          onSelect={onSelect}
        />

        <View
          style={{
            backgroundColor: '#FFFFFF',
            paddingHorizontal: scaleSize(20),
            paddingTop: scaleSize(10),
            paddingBottom: scaleSize(14),
            minHeight: bottomBarHeight - scaleSize(54),
          }}>
          <Pressable
            onPress={() => setDescriptionExpanded((current) => !current)}
            style={{
              minHeight: scaleSize(38),
              flexDirection: 'row',
              alignItems: descriptionExpanded ? 'flex-start' : 'center',
              borderBottomWidth: 1,
              borderBottomColor: '#F0F0F0',
              paddingBottom: scaleSize(11),
            }}>
            {secondaryOptions?.length ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  marginRight: scaleSize(12),
                  marginTop: descriptionExpanded ? scaleSize(1) : 0,
                }}>
                {secondaryOptions.map((item, index) => (
                  <View
                    key={item.key}
                    style={{ marginRight: index === secondaryOptions.length - 1 ? 0 : scaleSize(8) }}>
                    <SecondaryChip
                      title={item.title}
                      active={item.key === selectedSecondaryKey}
                      scaleSize={scaleSize}
                      onPress={() => onSelectSecondary?.(item.key)}
                    />
                  </View>
                ))}
              </View>
            ) : null}

            <Text
              numberOfLines={descriptionExpanded ? undefined : 1}
              style={{
                flex: 1,
                fontSize: scaleSize(13),
                lineHeight: scaleSize(19),
                color: '#444444',
              }}>
              {selectedOption.subtitle}
            </Text>

            <Svg
              width={scaleSize(16)}
              height={scaleSize(16)}
              viewBox="0 0 16 16"
              fill="none"
              style={{
                marginLeft: scaleSize(8),
                marginTop: descriptionExpanded ? scaleSize(2) : 0,
                transform: [{ rotate: descriptionExpanded ? '180deg' : '0deg' }],
              }}>
              <Path
                d="M4 6L8 10L12 6"
                stroke="#222222"
                strokeWidth={1.6}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={onConfirm}
            style={{
              marginTop: scaleSize(14),
              height: scaleSize(48),
              borderRadius: scaleSize(24),
              backgroundColor: '#222222',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                fontSize: scaleSize(18),
                lineHeight: scaleSize(24),
                fontWeight: '700',
                color: '#FFFFFF',
              }}>
              {confirmLabel}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
