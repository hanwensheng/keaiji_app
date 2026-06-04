import { Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { useEffect, useMemo, useState } from 'react';

import type { DiyDraftAsset, DiyElement, DiyStickerPreset } from '@/features/diy-editor/types';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';

import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { StandardBottomSheet } from '@/components/ui/standard-bottom-sheet';

import {
  DiyBringToFrontIcon,
  DiyChevronDownIcon,
  DiyRemoveCircleIcon,
  DiySendToBackIcon,
} from '../diy-editor-icons';

const CUTOUT_GUIDE_PRESET_IMAGE = require('@/assets/images/cutout-guide-preset-guide.gif');
const CUTOUT_GUIDE_IMAGE_RATIO = 1125 / 2436;

type CommonPanelProps = {
  /** 是否显示弹层。 */
  visible: boolean;
  /** 关闭弹层时触发。 */
  onClose: () => void;
};

type ImagePanelProps = CommonPanelProps & {
  /** 选择图片时触发。 */
  onSelectFromAlbum: () => void;
};

type CutoutPanelProps = CommonPanelProps & {
  /** 当前面板模式。 */
  mode?: 'library' | 'guide';
  /** 抠图库结果列表。 */
  libraryAssets: DiyDraftAsset[];
  /** 资产 ID 到本地 URI 的映射。 */
  assetUriMap: Record<string, string>;
  /** 点击上传按钮时触发。 */
  onPressAdd: () => void;
  /** 在说明态点击“我知道了”时触发。 */
  onAcknowledgeGuide?: () => void;
  /** 点击图库项时触发。 */
  onSelectCutout: (assetId: string) => void;
  /** 删除图库项时触发。 */
  onDeleteCutout?: (assetId: string) => void;
  /** 底部弹层完全关闭后触发。 */
  onAfterClose?: () => void;
};

type TextPanelProps = CommonPanelProps & {
  /** 输入中的文字。 */
  value: string;
  /** 文字变化时触发。 */
  onChangeText: (value: string) => void;
  /** 新增文字时触发。 */
  onSubmit: () => void;
  /** 当前是否编辑已有文字。 */
  editingExisting?: boolean;
};

type StickerPanelProps = CommonPanelProps & {
  /** 贴纸列表。 */
  presets: DiyStickerPreset[];
  /** 选择贴纸时触发。 */
  onSelectSticker: (preset: DiyStickerPreset) => void;
};

type LayersPanelProps = CommonPanelProps & {
  /** 当前图层列表。 */
  layers: DiyElement[];
  /** 当前选中的元素 ID。 */
  selectedElementId?: string;
  /** 资产 ID 到本地 URI 的映射。 */
  assetUriMap: Record<string, string>;
  /** 选择图层时触发。 */
  onSelectLayer: (elementId: string) => void;
  /** 置顶图层。 */
  onBringLayerToFront: (elementId: string) => void;
  /** 置底图层。 */
  onSendLayerToBack: (elementId: string) => void;
  /** 删除图层。 */
  onDeleteLayer: (elementId: string) => void;
};

/**
 * 抠图预览棋盘背景。
 */
function CutoutCheckerboard({ size }: { size: number }) {
  const cell = size / 6;

  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        inset: 0,
        flexDirection: 'row',
        flexWrap: 'wrap',
      }}>
      {Array.from({ length: 36 }).map((_, index) => {
        const row = Math.floor(index / 6);
        const column = index % 6;
        const isDark = (row + column) % 2 === 0;

        return (
          <View
            key={index}
            style={{
              width: cell,
              height: cell,
              backgroundColor: isDark ? '#F1F1F1' : '#FFFFFF',
            }}
          />
        );
      })}
    </View>
  );
}

/**
 * 抠图结果统一预览盒子。
 */
function CutoutPreviewCard({
  imageUri,
  imageSource,
  size,
  borderRadius,
}: {
  imageUri?: string;
  imageSource?: ImageSourcePropType;
  size: number;
  borderRadius: number;
}) {
  const source = imageSource ?? (imageUri ? { uri: imageUri } : undefined);

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius,
        overflow: 'hidden',
        backgroundColor: '#FFFFFF',
      }}>
      <CutoutCheckerboard size={size} />
      {source ? (
        <Image
          source={source}
          resizeMode="contain"
          style={{
            width: '100%',
            height: '100%',
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * 抠图说明图。新素材是竖向大画布，主体在中间，按完整画布展示会显得很小。
 */
function CutoutGuidePresetImage({
  width,
  height,
}: {
  width: number;
  height: number;
}) {
  const imageHeight = width / CUTOUT_GUIDE_IMAGE_RATIO;

  return (
    <View
      style={{
        width,
        height,
        overflow: 'hidden',
        borderRadius: Math.min(width, height) * 0.14,
        backgroundColor: '#F7F8FA',
      }}>
      <Image
        source={CUTOUT_GUIDE_PRESET_IMAGE}
        resizeMode="cover"
        style={{
          width,
          height: imageHeight,
          marginTop: -(imageHeight - height) * 0.38,
        }}
      />
    </View>
  );
}

/**
 * 图片工具面板。
 */
export function DiyImagePanel({ visible, onClose, onSelectFromAlbum }: ImagePanelProps) {
  const { scaleSize } = useDesignScale();

  return (
    <StandardBottomSheet
      visible={visible}
      onClose={onClose}
      title="图片"
      description="从系统相册选择图片后，会先进入裁剪步骤，确认后再写入本地草稿目录。">
      <Pressable
        onPress={onSelectFromAlbum}
        style={{
          height: scaleSize(50),
          borderRadius: scaleSize(16),
          backgroundColor: '#222222',
          alignItems: 'center',
          justifyContent: 'center',
          width: '100%',
        }}>
        <Text style={{ color: '#FFFFFF', fontSize: scaleSize(15), fontWeight: '600' }}>
          从相册选择图片
        </Text>
      </Pressable>
    </StandardBottomSheet>
  );
}

/**
 * 抠图工具面板。
 */
export function DiyCutoutPanel({
  visible,
  onClose,
  mode = 'library',
  libraryAssets,
  assetUriMap,
  onPressAdd,
  onAcknowledgeGuide,
  onSelectCutout,
  onDeleteCutout,
  onAfterClose,
}: CutoutPanelProps) {
  const { scaleSize } = useDesignScale();
  const previewItems = libraryAssets.slice(0, 8);
  const isGuideMode = mode === 'guide';
  const [deleteMode, setDeleteMode] = useState(false);
  const librarySheetHeight = scaleSize(264);
  const libraryBottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(20),
  });
  const libraryTileSize = scaleSize(100);
  const libraryTileRadius = scaleSize(17);
  const guideBottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(20),
  });
  const guideImageWidth = scaleSize(304);
  const guideImageHeight = scaleSize(248);

  useEffect(() => {
    if (!visible || isGuideMode || libraryAssets.length === 0) {
      setDeleteMode(false);
    }
  }, [isGuideMode, libraryAssets.length, visible]);

  if (isGuideMode) {
    return (
      <BottomSheetModal
        visible={visible}
        onClose={onClose}
        onAfterClose={onAfterClose}
        closeOnOverlayPress
        sheetStyle={{
          minHeight: scaleSize(264),
          borderTopLeftRadius: scaleSize(24),
          borderTopRightRadius: scaleSize(24),
        }}>
        <View
          style={{
            width: '100%',
            alignItems: 'center',
            paddingTop: scaleSize(28),
            paddingHorizontal: scaleSize(20),
            paddingBottom: guideBottomPadding,
          }}>
          <CutoutGuidePresetImage width={guideImageWidth} height={guideImageHeight} />
          <Text
            style={{
              marginTop: scaleSize(20),
              color: '#222222',
              fontSize: scaleSize(20),
              lineHeight: scaleSize(28),
              fontStyle: 'normal',
              fontWeight: '500',
              textAlign: 'center',
            }}>
            AI 智能识别头像、人体
          </Text>
          <Text
            style={{
              marginTop: scaleSize(2),
              color: '#222222',
              fontSize: scaleSize(16),
              lineHeight: scaleSize(24),
              fontStyle: 'normal',
              fontWeight: '400',
              textAlign: 'center',
            }}>
            上传一张照片（不超过1M），我们将自动为您抠图
          </Text>
          <Pressable
            onPress={onAcknowledgeGuide}
            style={{
              marginTop: scaleSize(22),
              width: scaleSize(180),
              height: scaleSize(50),
              borderRadius: scaleSize(25),
              backgroundColor: '#222222',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                color: '#FFFFFF',
                fontSize: scaleSize(15),
                lineHeight: scaleSize(18),
                fontWeight: '600',
              }}>
              我知道了
            </Text>
          </Pressable>
        </View>
      </BottomSheetModal>
    );
  }

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      closeOnOverlayPress
      sheetStyle={{
        minHeight: librarySheetHeight,
        borderTopLeftRadius: scaleSize(24),
        borderTopRightRadius: scaleSize(24),
        paddingBottom: 0,
      }}>
      <View
        style={{
          minHeight: librarySheetHeight,
          paddingTop: scaleSize(34),
          paddingHorizontal: scaleSize(20),
          paddingBottom: libraryBottomPadding,
        }}>
        <View
          style={{
            height: scaleSize(20),
            justifyContent: 'center',
          }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(16),
              lineHeight: scaleSize(20),
              fontStyle: 'normal',
              fontWeight: '500',
              textAlign: 'center',
            }}>
            抠图图库
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            hitSlop={scaleSize(10)}
            style={{
              position: 'absolute',
              right: 0,
              top: 0,
              width: scaleSize(16),
              height: scaleSize(16),
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <DiyChevronDownIcon size={scaleSize(16)} color="#222222" />
          </Pressable>
        </View>

        <View
          style={{
            marginTop: scaleSize(20),
          }}>
          {deleteMode ? (
            <Pressable
              onPress={() => setDeleteMode((current) => !current)}
              style={{
                alignSelf: 'flex-start',
                marginBottom: scaleSize(16),
                paddingHorizontal: scaleSize(10),
                height: scaleSize(28),
                borderRadius: scaleSize(14),
                backgroundColor: deleteMode ? '#222222' : '#F4F4F4',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text
                style={{
                  color: deleteMode ? '#FFFFFF' : '#222222',
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(12),
                  fontWeight: '500',
                }}>
                完成
              </Text>
            </Pressable>
          ) : null}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{
              height: libraryTileSize,
            }}
            contentContainerStyle={{
              gap: scaleSize(14),
            }}>
            <Pressable
              onPress={onPressAdd}
              style={{
                width: libraryTileSize,
                height: libraryTileSize,
                borderRadius: libraryTileRadius,
                backgroundColor: '#F7F7F7',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(42),
                  lineHeight: scaleSize(42),
                  fontWeight: '300',
                }}>
                +
              </Text>
            </Pressable>

            {previewItems.map((asset) => (
              <Pressable
                key={asset.id}
                onPress={() => {
                  if (deleteMode) {
                    return;
                  }

                  onSelectCutout(asset.id);
                }}
                onLongPress={() => {
                  setDeleteMode(true);
                }}
                style={{
                  width: libraryTileSize,
                  height: libraryTileSize,
                  borderRadius: libraryTileRadius,
                  overflow: 'hidden',
                  backgroundColor: '#FFFFFF',
                }}>
                <CutoutPreviewCard
                  imageUri={assetUriMap[asset.id]}
                  size={libraryTileSize}
                  borderRadius={libraryTileRadius}
                />
                {deleteMode ? (
                  <Pressable
                    hitSlop={8}
                    onPress={() => {
                      onDeleteCutout?.(asset.id);
                    }}
                    style={{
                      position: 'absolute',
                      right: scaleSize(4),
                      top: scaleSize(4),
                      width: scaleSize(18),
                      height: scaleSize(18),
                      borderRadius: scaleSize(9),
                      backgroundColor: 'rgba(34,34,34,0.92)',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <Text
                      style={{
                        color: '#FFFFFF',
                        fontSize: scaleSize(12),
                        lineHeight: scaleSize(12),
                        fontWeight: '700',
                      }}>
                      ×
                    </Text>
                  </Pressable>
                ) : null}
              </Pressable>
            ))}
          </ScrollView>

          <Text
            style={{
              marginTop: scaleSize(32),
              color: '#666666',
              fontSize: scaleSize(12),
              lineHeight: scaleSize(12),
              textAlign: 'center',
            }}>
            上传一张照片（不超过1M），我们将自动为您抠图
          </Text>
        </View>
      </View>
    </BottomSheetModal>
  );
}

/**
 * 抠图功能说明弹层。
 */
export function DiyCutoutGuideSheet({
  visible,
  onClose,
  onAfterClose,
  onAcknowledge,
}: CommonPanelProps & {
  /** 半屏层完全关闭后触发。 */
  onAfterClose?: () => void;
  /** 阅读说明后继续抠图。 */
  onAcknowledge: () => void;
}) {
  const { scaleSize } = useDesignScale();
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(20),
  });
  const guideImageWidth = scaleSize(304);
  const guideImageHeight = scaleSize(248);

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      closeOnOverlayPress
      sheetStyle={{
        minHeight: scaleSize(264),
        borderTopLeftRadius: scaleSize(24),
        borderTopRightRadius: scaleSize(24),
      }}>
      <View
        style={{
          width: '100%',
          paddingTop: scaleSize(28),
          paddingHorizontal: scaleSize(20),
          paddingBottom: bottomPadding,
          alignItems: 'center',
        }}>
        <CutoutGuidePresetImage width={guideImageWidth} height={guideImageHeight} />
        <Text
          style={{
            marginTop: scaleSize(20),
            color: '#222222',
            fontSize: scaleSize(20),
            lineHeight: scaleSize(28),
            fontStyle: 'normal',
            fontWeight: '500',
            textAlign: 'center',
          }}>
          AI 智能识别头像、人体
        </Text>
        <Text
          style={{
            marginTop: scaleSize(4),
            color: '#222222',
            fontSize: scaleSize(16),
            lineHeight: scaleSize(24),
            fontStyle: 'normal',
            fontWeight: '400',
            textAlign: 'center',
          }}>
          上传一张照片（不超过1M），我们将自动为您抠图
        </Text>
        <Pressable
          onPress={onAcknowledge}
          style={{
            marginTop: scaleSize(22),
            width: scaleSize(180),
            height: scaleSize(50),
            borderRadius: scaleSize(25),
            backgroundColor: '#222222',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text
            style={{
              color: '#FFFFFF',
              fontSize: scaleSize(15),
              lineHeight: scaleSize(18),
              fontWeight: '600',
            }}>
            我知道了
          </Text>
        </Pressable>
      </View>
    </BottomSheetModal>
  );
}

/**
 * 抠图完成确认弹层。
 */
export function DiyCutoutResultSheet({
  visible,
  onClose,
  previewUri,
  onCancel,
  onConfirm,
  closeOnOverlayPress = true,
}: CommonPanelProps & {
  /** 抠图完成后的预览图。 */
  previewUri?: string;
  /** 暂不添加时触发。 */
  onCancel: () => void;
  /** 确认添加到手机壳时触发。 */
  onConfirm: () => void;
  /** 是否允许点击遮罩关闭。 */
  closeOnOverlayPress?: boolean;
}) {
  const { scaleSize } = useDesignScale();
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(20),
  });

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      closeOnOverlayPress={closeOnOverlayPress}
      sheetStyle={{ minHeight: scaleSize(264) }}>
      <View
        style={{
          width: '100%',
          paddingTop: scaleSize(14),
          paddingHorizontal: scaleSize(20),
          paddingBottom: bottomPadding,
          alignItems: 'center',
        }}>
        <View
          style={{
            width: scaleSize(48),
            height: scaleSize(4),
            borderRadius: 999,
            backgroundColor: '#D8D8D8',
          }}
        />
        <View style={{ marginTop: scaleSize(16) }}>
          <CutoutPreviewCard
            imageUri={previewUri}
            size={scaleSize(120)}
            borderRadius={scaleSize(18)}
          />
        </View>
        <Text
          style={{
            marginTop: scaleSize(14),
            color: '#222222',
            fontSize: scaleSize(20),
            lineHeight: scaleSize(28),
            fontStyle: 'normal',
            fontWeight: '500',
            textAlign: 'center',
          }}>
          抠图完成
        </Text>
        <Text
          style={{
            marginTop: scaleSize(4),
            color: '#222222',
            fontSize: scaleSize(16),
            lineHeight: scaleSize(24),
            fontStyle: 'normal',
            fontWeight: '400',
            textAlign: 'center',
          }}>
          是否添加到手机壳抠图
        </Text>
        <View
          style={{
            marginTop: scaleSize(18),
            width: '100%',
            flexDirection: 'row',
            gap: scaleSize(12),
          }}>
          <Pressable
            onPress={onCancel}
            style={{
              flex: 1,
              height: scaleSize(50),
              borderRadius: scaleSize(25),
              borderWidth: 1,
              borderColor: '#222222',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: '#FFFFFF',
            }}>
            <Text style={{ color: '#222222', fontSize: scaleSize(14), fontWeight: '500' }}>
              取消
            </Text>
          </Pressable>
          <Pressable
            onPress={onConfirm}
            style={{
              flex: 1,
              height: scaleSize(50),
              borderRadius: scaleSize(25),
              backgroundColor: '#222222',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text style={{ color: '#FFFFFF', fontSize: scaleSize(14), fontWeight: '600' }}>
              添加
            </Text>
          </Pressable>
        </View>
      </View>
    </BottomSheetModal>
  );
}

/**
 * 文字工具面板。
 */
export function DiyTextPanel({
  visible,
  onClose,
  value,
  onChangeText,
  onSubmit,
  editingExisting = false,
}: TextPanelProps) {
  const { scaleSize } = useDesignScale();

  return (
    <StandardBottomSheet
      visible={visible}
      onClose={onClose}
      title="文字"
      description="输入文案后会插入到当前场景，可在画布上拖拽、缩放、旋转。"
      keyboardAvoiding>
      <View style={{ width: '100%' }}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          autoFocus={visible}
          placeholder="请输入需要展示的文案"
          placeholderTextColor="#B4B4B4"
          multiline
          textAlignVertical="top"
          style={{
            minHeight: scaleSize(92),
            borderRadius: scaleSize(16),
            backgroundColor: '#F7F7F7',
            paddingHorizontal: scaleSize(14),
            paddingVertical: scaleSize(12),
            color: '#222222',
            fontSize: scaleSize(14),
            lineHeight: scaleSize(20),
          }}
        />

        <Pressable
          onPress={onSubmit}
          style={{
            marginTop: scaleSize(12),
            height: scaleSize(50),
            borderRadius: scaleSize(25),
            backgroundColor: '#222222',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text style={{ color: '#FFFFFF', fontSize: scaleSize(15), fontWeight: '600' }}>
            {editingExisting ? '更新文字' : '添加文字'}
          </Text>
        </Pressable>
      </View>
    </StandardBottomSheet>
  );
}

/**
 * 贴纸工具面板。
 */
export function DiyStickerPanel({
  visible,
  onClose,
  presets,
  onSelectSticker,
}: StickerPanelProps) {
  const { scaleSize } = useDesignScale();
  const styleGroups = useMemo(
    () =>
      presets.reduce(
        (groups, preset) => {
          const key = preset.styleKey ?? 'default';
          const label = preset.styleLabel ?? '全部';

          if (!groups.some((item) => item.key === key)) {
            groups.push({ key, label });
          }

          return groups;
        },
        [] as { key: string; label: string }[]
      ),
    [presets]
  );
  const allStyleGroups = useMemo(
    () => styleGroups,
    [styleGroups]
  );
  const [activeStyleKey, setActiveStyleKey] = useState(allStyleGroups[0]?.key ?? 'default');

  useEffect(() => {
    if (!visible) {
      return;
    }

    if (allStyleGroups.length === 0) {
      setActiveStyleKey('default');
      return;
    }

    if (!allStyleGroups.some((group) => group.key === activeStyleKey)) {
      setActiveStyleKey(allStyleGroups[0].key);
    }
  }, [activeStyleKey, allStyleGroups, visible]);

  const filteredPresets = presets.filter((preset) => {
    const presetStyleKey = preset.styleKey ?? 'default';
    return presetStyleKey === activeStyleKey;
  });

  return (
    <StandardBottomSheet
      visible={visible}
      onClose={onClose}
      title="贴纸"
      description="">
      <View style={{ width: '100%' }}>
        {allStyleGroups.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
              paddingBottom: scaleSize(12),
              gap: scaleSize(8),
            }}>
            {allStyleGroups.map((group) => {
              const active = group.key === activeStyleKey;

              return (
                <Pressable
                  key={group.key}
                  onPress={() => setActiveStyleKey(group.key)}
                  style={{
                    minWidth: scaleSize(64),
                    height: scaleSize(32),
                    borderRadius: scaleSize(16),
                    paddingHorizontal: scaleSize(14),
                    backgroundColor: active ? '#222222' : '#F1F1F1',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <Text
                    style={{
                      color: active ? '#FFFFFF' : '#666666',
                      fontSize: scaleSize(13),
                      lineHeight: scaleSize(16),
                      fontWeight: active ? '600' : '500',
                    }}>
                    {group.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        <View
          style={{
            width: '100%',
            flexDirection: 'row',
            flexWrap: 'wrap',
            marginHorizontal: -scaleSize(4),
          }}>
          {filteredPresets.map((preset) => (
            <Pressable
              key={preset.key}
              onPress={() => onSelectSticker(preset)}
              style={{
                width: '20%',
                aspectRatio: 1,
                paddingHorizontal: scaleSize(4),
                paddingBottom: scaleSize(8),
              }}>
              <View
                style={{
                  flex: 1,
                  borderRadius: scaleSize(14),
                  backgroundColor: '#F7F7F7',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                }}>
                <Image
                  source={{ uri: preset.imageUri }}
                  resizeMode="contain"
                  style={{
                    width: '68%',
                    height: '68%',
                  }}
                />
              </View>
            </Pressable>
          ))}
          {filteredPresets.length === 0 ? (
            <View
              style={{
                width: '100%',
                paddingVertical: scaleSize(30),
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text
                style={{
                  color: '#999999',
                  fontSize: scaleSize(14),
                  lineHeight: scaleSize(20),
                }}>
                暂无贴纸
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </StandardBottomSheet>
  );
}

/**
 * 图层面板。
 */
export function DiyLayersPanel({
  visible,
  onClose,
  layers,
  selectedElementId,
  assetUriMap,
  onSelectLayer,
  onBringLayerToFront,
  onSendLayerToBack,
  onDeleteLayer,
}: LayersPanelProps) {
  const { scaleSize } = useDesignScale();
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(20),
  });

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      closeOnOverlayPress
      sheetStyle={{
        minHeight: scaleSize(264),
        borderTopLeftRadius: scaleSize(30),
        borderTopRightRadius: scaleSize(30),
      }}>
      <View
        style={{
          paddingTop: scaleSize(18),
          paddingBottom: bottomPadding,
          backgroundColor: '#FFFFFF',
        }}>
        <View
          style={{
            minHeight: scaleSize(36),
            justifyContent: 'center',
            paddingHorizontal: scaleSize(20),
          }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(20),
              lineHeight: scaleSize(28),
              fontStyle: 'normal',
              fontWeight: '500',
              textAlign: 'center',
            }}>
            图层管理
          </Text>
          <Pressable
            accessibilityRole="button"
            hitSlop={10}
            onPress={onClose}
            style={{
              position: 'absolute',
              right: scaleSize(20),
              top: scaleSize(2),
              width: scaleSize(32),
              height: scaleSize(32),
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <DiyChevronDownIcon size={scaleSize(18)} color="#222222" />
          </Pressable>
        </View>

        <View
          style={{
            marginTop: scaleSize(10),
            height: 0.5,
            backgroundColor: '#E9E9E9',
          }}
        />

        <ScrollView
          bounces={false}
          style={{ maxHeight: scaleSize(276) }}
          showsVerticalScrollIndicator={false}>
          {layers.map((item) => {
            const active = item.id === selectedElementId;
            const activeTextColor = active ? '#222222' : '#5F5F5F';
            const isTopLayer = item.id === layers[0]?.id;
            const isBottomLayer = item.id === layers[layers.length - 1]?.id;
            const previewUri =
              item.type === 'image' || item.type === 'cutout'
                ? assetUriMap[item.assetId]
                : item.type === 'sticker'
                  ? item.imageUri
                  : undefined;

            return (
              <Pressable
                key={item.id}
                onPress={() => onSelectLayer(item.id)}
                style={{
                  minHeight: scaleSize(58),
                  backgroundColor: active ? '#F8F8F8' : '#FFFFFF',
                  paddingLeft: scaleSize(22),
                  paddingRight: scaleSize(18),
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderBottomWidth: 0.5,
                  borderBottomColor: '#E9E9E9',
                }}>
                <View
                  style={{
                    flex: 1,
                    minWidth: 0,
                    paddingRight: scaleSize(12),
                  }}>
                  {previewUri ? (
                    <View
                      style={{
                        width: scaleSize(44),
                        height: scaleSize(44),
                        borderRadius: scaleSize(10),
                        overflow: 'hidden',
                        backgroundColor: '#F5F5F5',
                      }}>
                      <Image
                        source={{ uri: previewUri }}
                        resizeMode="contain"
                        style={{
                          width: '100%',
                          height: '100%',
                        }}
                      />
                    </View>
                  ) : item.type === 'text' ? (
                    <Text
                      numberOfLines={1}
                      style={{
                        color: activeTextColor,
                        fontSize: scaleSize(14),
                        lineHeight: scaleSize(18),
                        fontWeight: '400',
                      }}>
                      {item.text || '文字'}
                    </Text>
                  ) : item.type === 'sticker' ? (
                    <Text
                      numberOfLines={1}
                      style={{
                        color: activeTextColor,
                        fontSize: scaleSize(24),
                        lineHeight: scaleSize(28),
                      }}>
                      {item.label}
                    </Text>
                  ) : (
                    <Text
                      numberOfLines={1}
                      style={{
                        color: activeTextColor,
                        fontSize: scaleSize(14),
                        lineHeight: scaleSize(18),
                        fontWeight: '400',
                      }}>
                      {item.name}
                    </Text>
                  )}
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSize(18) }}>
                  {!isTopLayer ? (
                    <Pressable
                      hitSlop={8}
                      onPress={(event) => {
                        event.stopPropagation();
                        onBringLayerToFront(item.id);
                      }}
                      style={{
                        width: scaleSize(22),
                        height: scaleSize(22),
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                      <DiyBringToFrontIcon size={scaleSize(18)} color="#222222" />
                    </Pressable>
                  ) : null}

                  {!isBottomLayer ? (
                    <Pressable
                      hitSlop={8}
                      onPress={(event) => {
                        event.stopPropagation();
                        onSendLayerToBack(item.id);
                      }}
                      style={{
                        width: scaleSize(22),
                        height: scaleSize(22),
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                      <DiySendToBackIcon size={scaleSize(18)} color="#222222" />
                    </Pressable>
                  ) : null}

                  <Pressable
                    hitSlop={8}
                    onPress={(event) => {
                      event.stopPropagation();
                      onDeleteLayer(item.id);
                    }}
                    style={{
                      width: scaleSize(22),
                      height: scaleSize(22),
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <DiyRemoveCircleIcon size={scaleSize(18)} color="#222222" />
                  </Pressable>
                </View>
              </Pressable>
            );
          })}

          {layers.length === 0 ? (
            <View
              style={{
                paddingVertical: scaleSize(30),
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text
                style={{
                  color: '#999999',
                  fontSize: scaleSize(14),
                  lineHeight: scaleSize(20),
                }}>
                暂无图层
              </Text>
            </View>
          ) : null}
        </ScrollView>
      </View>
    </BottomSheetModal>
  );
}
