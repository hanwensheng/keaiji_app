import { useEffect, useState, type ReactNode } from 'react';
import type { ImageLoadEventData, ImageSourcePropType, LayoutChangeEvent, NativeSyntheticEvent } from 'react-native';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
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
  /** 当前选项下可横向切换的预览图列表。 */
  previewImages?: ImageSourcePropType[];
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

export type SelectionConfirmPayload = {
  /** 当前确认的选项 key。 */
  selectedKey: string;
  /** 当前顶部素材切换图下标。 */
  previewIndex: number;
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
  onConfirm: (payload?: SelectionConfirmPayload) => void;
  /** 进入页面时默认展示的顶部素材图下标。 */
  initialPreviewIndex?: number;
  /** 点击中间主预览图时触发。 */
  onPressPreviewImage?: (payload: SelectionConfirmPayload) => void;
  /** 自定义顶部预览区，底部 tab/文案/按钮仍沿用原选择页逻辑。 */
  renderPreviewStage?: (payload: {
    selectedOption: SelectionOption;
    previewIndex: number;
    setPreviewIndex: (nextIndex: number) => void;
    previewStageHeight: number;
  }) => ReactNode;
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
  /** 确认按钮是否禁用。 */
  confirmDisabled?: boolean;
  /** 无选项时底部文案。 */
  emptySubtitle?: string;
  /** 页面视觉模式。 */
  appearance?: 'default' | 'darkPreview';
};

/**
 * 选择页顶部返回按钮。
 */
function BackButton({ size, onPress, color = '#15171E' }: { size: number; onPress: () => void; color?: string }) {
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
          stroke={color}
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
  const activeWidthPercent = 57.6;
  const inactiveWidthPercent = 42.4;
  const leftTabWidth = activeIndex === 0 ? `${activeWidthPercent}%` : `${inactiveWidthPercent}%`;
  const rightTabWidth = activeIndex === 0 ? `${inactiveWidthPercent}%` : `${activeWidthPercent}%`;
  const containerHeight = scaleSize(54);
  const svgHeight = scaleSize(54);
  const baseShapePath =
    'M0 24C0 10.7452 10.7452 0 24 0H351C364.255 0 375 10.7452 375 24V54H0V24Z';
  const selectedLeftShapePath =
    'M0 24C0 10.7452 10.7452 0 24 0H167.092C178.183 0 187.781 7.618 191.358 18.117C196.704 33.806 205.604 54 216 54C211 54 0 54 0 54V24Z';
  const selectedRightShapePath =
    'M375 24C375 10.7452 364.255 0 351 0H207.908C196.817 0 187.219 7.618 183.642 18.117C178.296 33.806 169.396 54 159 54C164 54 375 54 375 54V24Z';

  return (
    <View
      style={{
        height: containerHeight,
        overflow: 'hidden',
        position: 'relative',
      }}>
      <Svg
        width="100%"
        height={svgHeight}
        viewBox="0 0 375 54"
        preserveAspectRatio="none"
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
        }}>
        <Path d={baseShapePath} fill="#EDEDED" />
        <Path d={activeIndex === 0 ? selectedLeftShapePath : selectedRightShapePath} fill="#FFFFFF" />
      </Svg>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'stretch',
          height: '100%',
        }}>
        {tabs.map((tab, index) => {
          const isActive = index === activeIndex;
          const tabWidth = index === 0 ? leftTabWidth : rightTabWidth;

          return (
            <Pressable
              key={tab.key}
              onPress={() => onSelect(tab.key)}
              style={{
                width: tabWidth,
                height: '100%',
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: scaleSize(16),
              }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  maxWidth: '100%',
                }}>
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: scaleSize(16),
                    lineHeight: scaleSize(22),
                    fontWeight: isActive ? '700' : '500',
                    color: isActive ? '#222222' : '#999999',
                  }}>
                  {tab.title}
                </Text>
                {isActive ? (
                  <View style={{ marginLeft: scaleSize(6) }}>
                    <CheckBadge size={scaleSize(16)} />
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}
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
        backgroundColor: active ? '#FFFFFF' : '#F2F2F2',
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
  return options.find((item) => item.key === selectedKey) ?? options[0] ?? null;
}

/**
 * 获取当前选项对应的预览图列表。
 */
function getOptionPreviewImages(option?: SelectionOption) {
  if (!option) {
    return [] as ImageSourcePropType[];
  }

  return option.previewImages?.length ? option.previewImages : [option.image];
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
  initialPreviewIndex = 0,
  onPressPreviewImage,
  renderPreviewStage,
  hasTabBar = false,
  secondaryOptions,
  selectedSecondaryKey,
  onSelectSecondary,
  confirmLabel = '确认选择',
  confirmDisabled = false,
  emptySubtitle = '正在加载...',
  appearance = 'default',
}: SelectionOptionPageProps) {
  const { width, height, scaleSize } = useDesignScale();
  const insets = useSafeAreaInsets();
  const detectedBottomInset = useBottomSafeSpacing();
  const selectedOption = getSelectedOption(options, selectedKey);
  const previewImages = getOptionPreviewImages(selectedOption);
  const bottomInset = hasTabBar ? 0 : detectedBottomInset;
  const bottomBarHeight = scaleSize(168) + bottomInset;
  const [bottomPanelHeight, setBottomPanelHeight] = useState<number | null>(null);
  const measuredBottomBarHeight = bottomPanelHeight ?? bottomBarHeight;
  const previewSectionTopPadding = deviceLabel ? scaleSize(18) : scaleSize(12);
  const topHeaderHeight =
    insets.top + (deviceLabel ? scaleSize(58) : scaleSize(44)) + (deviceLabel ? scaleSize(6) : 0);
  const previewStageMaxHeight = renderPreviewStage ? scaleSize(540) : scaleSize(452);
  const previewStageAvailableHeight = Math.max(
    0,
    height - topHeaderHeight - measuredBottomBarHeight - previewSectionTopPadding - scaleSize(12)
  );
  const previewStageMinHeight = renderPreviewStage ? 0 : scaleSize(300);
  const previewStageHeight = Math.min(
    previewStageMaxHeight,
    Math.max(previewStageMinHeight, previewStageAvailableHeight)
  );
  const previewImageMaxHeight = Math.max(scaleSize(220), previewStageHeight - scaleSize(28));
  const arrowSize = scaleSize(28);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [previewIndex, setPreviewIndex] = useState(initialPreviewIndex);
  const [previewImageLoading, setPreviewImageLoading] = useState(true);
  const [previewImageAspectRatio, setPreviewImageAspectRatio] = useState(1);
  const currentPreviewImage = previewImages[previewIndex] ?? selectedOption?.image;
  const previewImageWidth = width;
  const previewImageHeight = Math.min(previewImageWidth / Math.max(previewImageAspectRatio, 0.01), previewImageMaxHeight);
  const arrowCenterTop = scaleSize(24) + previewImageHeight / 2;
  const isDarkPreview = appearance === 'darkPreview';
  const pageBackgroundColor = isDarkPreview ? '#000000' : '#F2F2F2';
  const headerTextColor = isDarkPreview ? '#FFFFFF' : '#15171E';
  const secondaryTextColor = isDarkPreview ? 'rgba(255,255,255,0.62)' : '#999999';
  const previewBackgroundColor = isDarkPreview ? '#000000' : '#F2F2F2';

  /**
   * 当选项变化时重置文案展开状态，避免切换后保持旧状态。
   */
  useEffect(() => {
    setDescriptionExpanded(false);
    setPreviewIndex(Math.min(Math.max(0, initialPreviewIndex), Math.max(previewImages.length - 1, 0)));
  }, [initialPreviewIndex, previewImages.length, selectedKey]);

  useEffect(() => {
    setPreviewImageLoading(true);
  }, [currentPreviewImage]);

  const handlePreviewImageLoad = (event: NativeSyntheticEvent<ImageLoadEventData>) => {
    const nextWidth = event.nativeEvent.source?.width ?? 0;
    const nextHeight = event.nativeEvent.source?.height ?? 0;

    if (nextWidth > 0 && nextHeight > 0) {
      setPreviewImageAspectRatio(nextWidth / nextHeight);
    }

    setPreviewImageLoading(false);
  };

  const handleBottomPanelLayout = (event: LayoutChangeEvent) => {
    const nextHeight = event.nativeEvent.layout.height;

    setBottomPanelHeight((currentHeight) =>
      currentHeight === null || Math.abs(currentHeight - nextHeight) > 1 ? nextHeight : currentHeight
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: pageBackgroundColor }}>
      <View
        style={{
          paddingTop: insets.top,
          paddingHorizontal: scaleSize(12),
          paddingBottom: deviceLabel ? scaleSize(6) : 0,
        }}>
        {deviceLabel ? (
          <>
            <BackButton size={scaleSize(24)} onPress={onBack} color={headerTextColor} />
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
                  color: headerTextColor,
                }}>
                {title}
              </Text>
              <Text
                style={{
                  marginTop: scaleSize(2),
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(16),
                  color: secondaryTextColor,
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
              <BackButton size={scaleSize(24)} onPress={onBack} color={headerTextColor} />
            </View>
            <Text
              style={{
                position: 'absolute',
                left: scaleSize(26),
                top: scaleSize(11),
                right: 0,
                color: isDarkPreview ? '#FFFFFF' : '#222222',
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
          paddingTop: previewSectionTopPadding,
          paddingBottom: scaleSize(12),
          backgroundColor: previewBackgroundColor,
        }}>
        {renderPreviewStage ? (
          selectedOption ? (
            renderPreviewStage({
              selectedOption,
              previewIndex,
              setPreviewIndex,
              previewStageHeight,
            })
          ) : (
            <View
              style={{
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <ActivityIndicator size="small" color={isDarkPreview ? '#FFFFFF' : '#222222'} />
            </View>
          )
        ) : (
          <View
            style={{
              flex: 1,
              alignItems: 'center',
              justifyContent: 'flex-start',
            }}>
            <Pressable
              disabled={!onPressPreviewImage}
              onPress={() => {
                if (!selectedOption) {
                  return;
                }

                onPressPreviewImage?.({
                  selectedKey: selectedOption.key,
                  previewIndex,
                });
              }}
              style={{
                width,
                height: previewStageHeight,
                alignItems: 'center',
                justifyContent: 'flex-start',
                paddingTop: scaleSize(24),
              }}>
              {previewImageLoading ? (
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    top: scaleSize(24),
                    width: previewImageWidth,
                    height: previewImageHeight,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <ActivityIndicator size="small" color={isDarkPreview ? '#FFFFFF' : '#222222'} />
                </View>
              ) : null}
              {currentPreviewImage ? (
                <Image
                  source={currentPreviewImage}
                  resizeMode="cover"
                  fadeDuration={120}
                  onLoad={handlePreviewImageLoad}
                  onLoadEnd={() => setPreviewImageLoading(false)}
                  style={{
                    width: previewImageWidth,
                    height: previewImageHeight,
                    opacity: previewImageLoading ? 0 : 1,
                  }}
                />
              ) : null}
            </Pressable>

            <View
              style={{
                position: 'absolute',
                left: scaleSize(16),
                top: arrowCenterTop,
                marginTop: -arrowSize / 2,
              }}>
              <CarouselArrow
                direction="left"
                size={arrowSize}
                onPress={() => {
                  if (previewImages.length <= 1) {
                    return;
                  }

                  setPreviewIndex((current) => (current - 1 + previewImages.length) % previewImages.length);
                }}
              />
            </View>

            <View
              style={{
                position: 'absolute',
                right: scaleSize(16),
                top: arrowCenterTop,
                marginTop: -arrowSize / 2,
              }}>
              <CarouselArrow
                direction="right"
                size={arrowSize}
                onPress={() => {
                  if (previewImages.length <= 1) {
                    return;
                  }

                  setPreviewIndex((current) => (current + 1) % previewImages.length);
                }}
              />
            </View>

            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                bottom: scaleSize(6),
                left: 0,
                right: 0,
                alignItems: 'center',
              }}>
              <Text
                style={{
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(16),
                  fontWeight: '400',
                  color: '#999999',
                }}>
                {`${previewIndex + 1}/${Math.max(previewImages.length, 1)}`}
              </Text>
            </View>
          </View>
        )}
      </View>

      <View
        onLayout={handleBottomPanelLayout}
        style={{
          backgroundColor: '#FFFFFF',
          borderTopLeftRadius: scaleSize(28),
          borderTopRightRadius: scaleSize(28),
          overflow: 'hidden',
        }}>
        <CurvedTabs
          options={
            options.length
              ? options
              : [
                  {
                    key: '__loading__',
                    title: '加载中',
                    subtitle: emptySubtitle,
                    image: { uri: 'about:blank' },
                  },
                ]
          }
          selectedKey={options.length ? selectedKey : '__loading__'}
          scaleSize={scaleSize}
          onSelect={(key) => {
            if (options.length) {
              onSelect(key);
            }
          }}
        />

        <View
          style={{
            backgroundColor: '#FFFFFF',
            paddingHorizontal: scaleSize(20),
            paddingTop: scaleSize(10),
            paddingBottom: scaleSize(14) + bottomInset,
            minHeight: bottomBarHeight - scaleSize(54),
          }}>
          <View
            style={{
              minHeight: scaleSize(38),
              flexDirection: descriptionExpanded ? 'column' : 'row',
              alignItems: descriptionExpanded ? 'stretch' : 'center',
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
                  marginTop: 0,
                  marginBottom: descriptionExpanded ? scaleSize(8) : 0,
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

            <View
              style={{
                flex: descriptionExpanded ? undefined : 1,
                minWidth: 0,
                flexDirection: 'row',
                alignItems: descriptionExpanded ? 'flex-start' : 'center',
              }}>
              <Text
                numberOfLines={descriptionExpanded ? undefined : 1}
                style={{
                  flex: 1,
                  fontSize: scaleSize(13),
                  lineHeight: scaleSize(19),
                  color: '#444444',
                }}>
                {selectedOption?.subtitle || emptySubtitle}
              </Text>

              <Pressable
                accessibilityRole="button"
                hitSlop={scaleSize(10)}
                onPress={() => setDescriptionExpanded((current) => !current)}
                style={{
                  marginLeft: scaleSize(8),
                  marginTop: descriptionExpanded ? scaleSize(2) : 0,
                  width: scaleSize(20),
                  height: scaleSize(20),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Svg
                  width={scaleSize(16)}
                  height={scaleSize(16)}
                  viewBox="0 0 16 16"
                  fill="none"
                  style={{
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
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={confirmDisabled || !selectedOption}
            onPress={() => {
              if (confirmDisabled || !selectedOption) {
                return;
              }

              onConfirm({
                selectedKey,
                previewIndex,
              });
            }}
            style={{
              marginTop: scaleSize(14),
              height: scaleSize(48),
              borderRadius: scaleSize(24),
              backgroundColor: '#222222',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: confirmDisabled || !selectedOption ? 0.45 : 1,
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
