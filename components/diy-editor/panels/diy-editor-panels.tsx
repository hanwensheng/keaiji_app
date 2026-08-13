import { Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import type { DimensionValue, ImageSourcePropType } from 'react-native';
import { memo, useEffect, useMemo, useState } from 'react';

import { resolveCachedDeviceAssetUri } from '@/features/app-cache/model-cache';
import type { DiyDraftAsset, DiyElement, DiyStickerPreset } from '@/features/diy-editor/types';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';

import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { StandardBottomSheet } from '@/components/ui/standard-bottom-sheet';

import {
  DiyBringToFrontIcon,
  DiyChevronDownIcon,
  DiyCutoutHistoryDeleteIcon,
  DiyCutoutLibraryDeleteIcon,
  DiyRemoveCircleIcon,
  DiySendToBackIcon,
} from '../diy-editor-icons';

const CUTOUT_GUIDE_PRESET_IMAGE = require('@/assets/images/cutout-guide-preset-guide.gif');
const CUTOUT_GUIDE_IMAGE_RATIO = 1125 / 2436;
const CUTOUT_GUIDE_IMAGE_WIDTH_SCALE = 1.12;
const CUTOUT_GUIDE_IMAGE_HEIGHT_SCALE = 1;
const STICKER_IMAGE_RETRY_DELAY_MS = 260;

type CommonPanelProps = {
  /** 是否显示弹层。 */
  visible: boolean;
  /** 关闭弹层时触发。 */
  onClose: () => void;
};

type ImagePanelProps = CommonPanelProps & {
  /** 选择相册图片时触发。 */
  onSelectFromAlbum: () => void;
  /** 拍摄图片时触发。 */
  onSelectFromCamera: () => void;
  /** 底部弹层完全关闭后触发。 */
  onAfterClose?: () => void;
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
  onSelectSticker: (preset: DiyStickerPreset) => void | Promise<void>;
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
  height,
}: {
  height: number;
}) {
  const { width: screenWidth } = useDesignScale();
  const [containerWidth, setContainerWidth] = useState(0);
  const imageWidth = screenWidth * CUTOUT_GUIDE_IMAGE_WIDTH_SCALE;
  const imageHeight = imageWidth > 0 ? (imageWidth / CUTOUT_GUIDE_IMAGE_RATIO) * CUTOUT_GUIDE_IMAGE_HEIGHT_SCALE : height;
  const imageOffsetLeft = containerWidth > 0 ? -(imageWidth - containerWidth) / 2 : 0;

  return (
    <View
      onLayout={(event) => setContainerWidth(event.nativeEvent.layout.width)}
      style={{
        width: '100%',
        height,
        backgroundColor: '#FFFFFF',
        overflow: 'hidden',
      }}>
      <Image
        source={CUTOUT_GUIDE_PRESET_IMAGE}
        resizeMode="stretch"
        style={{
          width: imageWidth,
          height: imageHeight,
          marginLeft: imageOffsetLeft,
          marginTop: -(imageHeight - height) * 0.28,
        }}
      />
    </View>
  );
}

const RetryableStickerImage = memo(function RetryableStickerImage({
  uri,
  sizeRatio,
}: {
  uri: string;
  sizeRatio: DimensionValue;
}) {
  const [retryVersion, setRetryVersion] = useState(0);
  const [resolvedUri, setResolvedUri] = useState(uri);

  useEffect(() => {
    let cancelled = false;

    setRetryVersion(0);
    setResolvedUri(uri);
    void resolveCachedDeviceAssetUri(uri, {
      strategy: 'fast',
      priority: 'normal',
    }).then((cachedUri) => {
      if (!cancelled && cachedUri) {
        setResolvedUri(cachedUri);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [uri]);

  return (
    <Image
      key={`${resolvedUri}-${retryVersion}`}
      source={{ uri: resolvedUri }}
      resizeMode="contain"
      onError={() => {
        if (retryVersion >= 2) {
          return;
        }

        setTimeout(() => {
          setRetryVersion((current) => (current >= 2 ? current : current + 1));
        }, STICKER_IMAGE_RETRY_DELAY_MS);
      }}
      style={{
        width: sizeRatio,
        height: sizeRatio,
      }}
    />
  );
});

function CutoutSheetCloseButton({
  onPress,
}: {
  onPress: () => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={scaleSize(10)}
      style={{
        position: 'absolute',
        right: scaleSize(16),
        top: scaleSize(16),
        width: scaleSize(16),
        height: scaleSize(16),
        borderRadius: scaleSize(8),
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text
        style={{
          color: '#A3A3A3',
          fontSize: scaleSize(15),
          fontWeight: '400',
        }}>
        ×
      </Text>
    </Pressable>
  );
}

function CutoutStatusBadge({
  variant,
}: {
  variant: 'success' | 'error';
}) {
  const { scaleSize } = useDesignScale();
  const isSuccess = variant === 'success';

  return (
    <View
      style={{
        width: scaleSize(16),
        height: scaleSize(16),
        borderRadius: scaleSize(8),
        backgroundColor: isSuccess ? '#222222' : '#FF4D4F',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text
        style={{
          color: '#FFFFFF',
          fontSize: scaleSize(11),
          fontWeight: '700',
        }}>
        {isSuccess ? '✓' : '×'}
      </Text>
    </View>
  );
}

function CutoutGuideSheetContent({
  onClose,
  onAcknowledge,
}: {
  onClose: () => void;
  onAcknowledge: () => void;
}) {
  const { scaleSize } = useDesignScale();
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(20),
  });
  const guideCardHeight = scaleSize(330);
  const guideImageHeight = guideCardHeight * 0.66;

  return (
    <View
      style={{
        width: '100%',
        alignItems: 'center',
        paddingTop: scaleSize(22),
        paddingHorizontal: scaleSize(20),
        paddingBottom: bottomPadding,
      }}>
      <CutoutSheetCloseButton onPress={onClose} />
      <View
        style={{
          alignSelf: 'stretch',
          marginHorizontal: scaleSize(10),
          height: guideCardHeight,
          marginTop: scaleSize(16),
          borderRadius: scaleSize(28),
          backgroundColor: '#FFFFFF',
          alignItems: 'center',
          overflow: 'hidden',
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: scaleSize(6) },
          shadowOpacity: 0.06,
          shadowRadius: scaleSize(18),
          elevation: 4,
        }}>
        <CutoutGuidePresetImage height={guideImageHeight} />
        <Text
          style={{
            marginTop: scaleSize(30),
            color: '#222222',
            fontSize: scaleSize(18),
            fontWeight: '500',
            textAlign: 'center',
          }}>
          AI 智能识别头像、人体
        </Text>
        <Text
          style={{
            marginTop: scaleSize(4),
            color: '#222222',
            fontSize: scaleSize(18),
            fontWeight: '500',
            textAlign: 'center',
          }}>
          一键自动为您抠图
        </Text>
      </View>
      <Pressable
        onPress={onAcknowledge}
        style={{
          marginTop: scaleSize(22),
          width: '100%',
          height: scaleSize(50),
          borderRadius: scaleSize(25),
          borderWidth: 1,
          borderColor: '#222222',
          backgroundColor: '#FFFFFF',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Text
          style={{
            color: '#222222',
            fontSize: scaleSize(15),
            fontWeight: '500',
          }}>
          我知道了
        </Text>
      </Pressable>
    </View>
  );
}

/**
 * 图片工具面板。
 */
export function DiyImagePanel({
  visible,
  onClose,
  onSelectFromAlbum,
  onSelectFromCamera,
  onAfterClose,
}: ImagePanelProps) {
  const { scaleSize } = useDesignScale();
  const bottomSpacing = useBottomSafeSpacing({
    minimum: scaleSize(18),
    iosExtra: scaleSize(16),
  });

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      closeOnOverlayPress
      sheetStyle={{
        borderTopLeftRadius: scaleSize(22),
        borderTopRightRadius: scaleSize(22),
        overflow: 'hidden',
        backgroundColor: '#F6F6F6',
      }}>
      <Pressable
        onPress={onSelectFromCamera}
        style={{
          height: scaleSize(57),
          backgroundColor: '#FFFFFF',
          borderBottomWidth: 0.5,
          borderBottomColor: '#EEEEEE',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Text style={{ color: '#15171E', fontSize: scaleSize(16) }}>拍摄</Text>
      </Pressable>
      <Pressable
        onPress={onSelectFromAlbum}
        style={{
          height: scaleSize(57),
          backgroundColor: '#FFFFFF',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Text style={{ color: '#15171E', fontSize: scaleSize(16) }}>从手机相册选择</Text>
      </Pressable>
      <View style={{ height: scaleSize(10) }} />
      <Pressable
        onPress={onClose}
        style={{
          height: scaleSize(56) + bottomSpacing,
          paddingBottom: bottomSpacing,
          backgroundColor: '#FFFFFF',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Text style={{ color: '#15171E', fontSize: scaleSize(16) }}>取消</Text>
      </Pressable>
    </BottomSheetModal>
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
  const previewItems = libraryAssets;
  const isGuideMode = mode === 'guide';
  const [deleteMode, setDeleteMode] = useState(false);
  const librarySheetHeight = scaleSize(246);
  const libraryBottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(22),
    iosExtra: scaleSize(18),
  });
  const libraryTileSize = scaleSize(100);
  const libraryTileRadius = scaleSize(18);
  const libraryDeleteIconOffset = scaleSize(8);
  const libraryTileFrameSize = libraryTileSize + libraryDeleteIconOffset;
  const libraryGridGap = scaleSize(5);
  const libraryGridHeight = libraryTileFrameSize * 2 + libraryGridGap;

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
          minHeight: scaleSize(312),
          borderTopLeftRadius: scaleSize(24),
          borderTopRightRadius: scaleSize(24),
        }}>
        <CutoutGuideSheetContent onClose={onClose} onAcknowledge={onAcknowledgeGuide ?? onClose} />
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
          paddingTop: scaleSize(24),
          paddingHorizontal: scaleSize(18),
          paddingBottom: libraryBottomPadding,
        }}>
        <View
          style={{
            minHeight: scaleSize(32),
            flexDirection: 'row',
            alignItems: 'center',
          }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setDeleteMode((current) => !current)}
            hitSlop={scaleSize(10)}
            style={{
              width: scaleSize(24),
              height: scaleSize(24),
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <DiyCutoutLibraryDeleteIcon size={scaleSize(16)} color="#222222" />
          </Pressable>
          <Text
            style={{
              flex: 1,
              color: '#222222',
              fontSize: scaleSize(18),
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
              width: scaleSize(24),
              height: scaleSize(24),
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <DiyChevronDownIcon size={scaleSize(20)} color="#222222" />
          </Pressable>
        </View>

        <View
          style={{
            marginTop: scaleSize(22),
          }}>
          <ScrollView
            showsVerticalScrollIndicator
            style={{
              height: libraryGridHeight,
            }}
            contentContainerStyle={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              rowGap: libraryGridGap,
              columnGap: libraryGridGap,
              paddingHorizontal: scaleSize(2),
              paddingVertical: scaleSize(2),
            }}>
            <Pressable
              onPress={onPressAdd}
              style={{
                width: libraryTileFrameSize,
                height: libraryTileFrameSize,
                paddingTop: libraryDeleteIconOffset,
                paddingRight: libraryDeleteIconOffset,
              }}>
              <View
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
                    fontSize: scaleSize(46),
                    fontWeight: '200',
                  }}>
                  +
                </Text>
              </View>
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
                  width: libraryTileFrameSize,
                  height: libraryTileFrameSize,
                  paddingTop: libraryDeleteIconOffset,
                  paddingRight: libraryDeleteIconOffset,
                }}>
                <View
                  style={{
                    width: libraryTileSize,
                    height: libraryTileSize,
                    borderRadius: libraryTileRadius,
                    backgroundColor: '#FFFFFF',
                  }}>
                  <CutoutPreviewCard
                    imageUri={assetUriMap[asset.id]}
                    size={libraryTileSize}
                    borderRadius={libraryTileRadius}
                  />
                </View>
                {deleteMode ? (
                  <Pressable
                    hitSlop={8}
                    onPress={() => {
                      onDeleteCutout?.(asset.id);
                    }}
                    style={{
                      position: 'absolute',
                      right: 0,
                      top: 0,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <DiyCutoutHistoryDeleteIcon size={scaleSize(16)} color="#222222" />
                  </Pressable>
                ) : null}
              </Pressable>
            ))}
          </ScrollView>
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

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      closeOnOverlayPress
      sheetStyle={{
        minHeight: scaleSize(312),
        borderTopLeftRadius: scaleSize(24),
        borderTopRightRadius: scaleSize(24),
      }}>
      <CutoutGuideSheetContent onClose={onClose} onAcknowledge={onAcknowledge} />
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
  variant = 'success',
  title,
  description,
  primaryLabel,
  secondaryLabel,
}: CommonPanelProps & {
  /** 抠图完成后的预览图。 */
  previewUri?: string;
  /** 暂不添加时触发。 */
  onCancel: () => void;
  /** 确认添加到手机壳时触发。 */
  onConfirm: () => void;
  /** 是否允许点击遮罩关闭。 */
  closeOnOverlayPress?: boolean;
  /** 结果弹层状态。 */
  variant?: 'success' | 'not-recognized' | 'limit-reached';
  /** 自定义标题。 */
  title?: string;
  /** 自定义描述。 */
  description?: string;
  /** 主按钮文案。 */
  primaryLabel?: string;
  /** 次按钮文案。 */
  secondaryLabel?: string;
}) {
  const { scaleSize } = useDesignScale();
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(20),
  });
  const isSuccess = variant === 'success';
  const isSingleAction = variant === 'limit-reached';
  const resolvedTitle = title ?? (isSuccess ? '抠图完成' : '抠图失败');
  const resolvedDescription =
    description ??
    (variant === 'success'
      ? '是否添加到手机壳抠图'
      : variant === 'not-recognized'
        ? '未能识别出您上传的图片'
        : '今日抠图额度已达上限！');
  const resolvedPrimaryLabel =
    primaryLabel ??
    (variant === 'success' ? '添加' : variant === 'not-recognized' ? '再次上传' : '我知道了');
  const resolvedSecondaryLabel = secondaryLabel ?? '取消';

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      closeOnOverlayPress={closeOnOverlayPress}
      sheetStyle={{
        minHeight: scaleSize(274),
        borderTopLeftRadius: scaleSize(24),
        borderTopRightRadius: scaleSize(24),
      }}>
      <View
        style={{
          width: '100%',
          paddingTop: scaleSize(20),
          paddingHorizontal: scaleSize(20),
          paddingBottom: bottomPadding,
          alignItems: 'center',
        }}>
        <View style={{ marginTop: scaleSize(2) }}>
          <CutoutPreviewCard
            imageUri={previewUri}
            size={scaleSize(106)}
            borderRadius={scaleSize(18)}
          />
        </View>
        <View
          style={{
            marginTop: scaleSize(14),
            flexDirection: 'row',
            alignItems: 'center',
            gap: scaleSize(6),
          }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(20),
              fontWeight: '500',
              textAlign: 'center',
            }}>
            {resolvedTitle}
          </Text>
          <CutoutStatusBadge variant={isSuccess ? 'success' : 'error'} />
        </View>
        <Text
          style={{
            marginTop: scaleSize(4),
            color: isSuccess ? '#222222' : '#444444',
            fontSize: scaleSize(15),
            fontWeight: '400',
            textAlign: 'center',
          }}>
          {resolvedDescription}
        </Text>
        <View
          style={{
            marginTop: scaleSize(18),
            width: '100%',
            flexDirection: isSingleAction ? 'column' : 'row',
            gap: scaleSize(12),
          }}>
          {isSingleAction ? null : (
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
                {resolvedSecondaryLabel}
              </Text>
            </Pressable>
          )}
          <Pressable
            onPress={isSingleAction ? onClose : onConfirm}
            style={{
              flex: isSingleAction ? undefined : 1,
              width: isSingleAction ? '100%' : undefined,
              height: scaleSize(50),
              borderRadius: scaleSize(25),
              backgroundColor: isSingleAction ? '#FFFFFF' : '#222222',
              borderWidth: isSingleAction ? 1 : 0,
              borderColor: '#222222',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                color: isSingleAction ? '#222222' : '#FFFFFF',
                fontSize: scaleSize(14),
                fontWeight: isSingleAction ? '500' : '600',
              }}>
              {resolvedPrimaryLabel}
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
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(20),
    iosExtra: scaleSize(20),
  });
  const styleGroups = useMemo(
    () =>
      presets.reduce(
        (groups, preset) => {
          const key = preset.styleKey ?? 'default';
          const label = preset.styleLabel ?? '全部';
          const imageUri = preset.cachedStyleImageUri ?? preset.styleImageUri;

          if (!groups.some((item) => item.key === key)) {
            groups.push({ key, label, imageUri });
          }

          return groups;
        },
        [] as { key: string; label: string; imageUri?: string }[]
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
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      closeOnOverlayPress
      sheetStyle={{
        minHeight: scaleSize(264),
        borderTopLeftRadius: scaleSize(24),
        borderTopRightRadius: scaleSize(24),
      }}>
      <View
        style={{
          width: '100%',
          minHeight: scaleSize(264),
          paddingTop: scaleSize(10),
          paddingHorizontal: scaleSize(20),
          paddingBottom: bottomPadding,
          position: 'relative',
        }}>
        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          style={{
            position: 'absolute',
            top: scaleSize(6),
            right: scaleSize(20),
            width: scaleSize(28),
            height: scaleSize(28),
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2,
          }}>
          <Text
            style={{
              color: '#999999',
              fontSize: scaleSize(18),
              fontWeight: '400',
            }}>
            ×
          </Text>
        </Pressable>

        {allStyleGroups.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{
              flexGrow: 0,
            }}
            contentContainerStyle={{
              paddingTop: scaleSize(2),
              paddingBottom: scaleSize(6),
              gap: scaleSize(8),
              paddingRight: scaleSize(32),
            }}>
            {allStyleGroups.map((group) => {
              const active = group.key === activeStyleKey;

              return (
                <Pressable
                  key={group.key}
                  onPress={() => setActiveStyleKey(group.key)}
                  style={{
                    minWidth: scaleSize(44),
                    height: scaleSize(44),
                    paddingHorizontal: scaleSize(10),
                    borderRadius: scaleSize(12),
                    backgroundColor: active ? '#017BF9' : '#F5F5F5',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                  }}>
                  {group.imageUri ? (
                    <RetryableStickerImage uri={group.imageUri} sizeRatio="76%" />
                  ) : (
                    <Text
                      style={{
                        color: active ? '#FFFFFF' : '#666666',
                        fontSize: scaleSize(11),
                        fontWeight: active ? '600' : '500',
                      }}>
                      {group.label}
                    </Text>
                  )}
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
            alignContent: 'flex-start',
            alignItems: 'flex-start',
            justifyContent: 'flex-start',
            marginTop: scaleSize(2),
            marginHorizontal: -scaleSize(4),
          }}>
          {filteredPresets.map((preset) => (
            <Pressable
              key={preset.key}
              onPress={() => void onSelectSticker(preset)}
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
                <RetryableStickerImage uri={preset.cachedImageUri ?? preset.imageUri} sizeRatio="68%" />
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
                }}>
                暂无贴纸
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </BottomSheetModal>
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
          {layers.map((item, index) => {
            const active = item.id === selectedElementId;
            const activeTextColor = active ? '#222222' : '#5F5F5F';
            const actionColor = '#222222';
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
                // The sheet is animated by a native host view. Keep row slots
                // fixed while zIndex order changes so Fabric never has to move
                // and recycle the same native row during sheet dismissal.
                key={`layer-slot-${index}`}
                accessibilityRole="button"
                accessibilityLabel={`图层：${item.name || item.type}${active ? '，已选中' : ''}`}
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
                      }}>
                      {item.label}
                    </Text>
                  ) : (
                    <Text
                      numberOfLines={1}
                      style={{
                        color: activeTextColor,
                        fontSize: scaleSize(14),
                        fontWeight: '400',
                      }}>
                      {item.name}
                    </Text>
                  )}
                </View>

                {active ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSize(18) }}>
                  {!isTopLayer ? (
                    <Pressable
                    key="bring-to-front"
                    accessibilityRole="button"
                    accessibilityLabel="置顶层"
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
                    <DiyBringToFrontIcon size={scaleSize(18)} color={actionColor} />
                    </Pressable>
                  ) : null}

                  {!isBottomLayer ? (
                    <Pressable
                    key="send-to-back"
                    accessibilityRole="button"
                    accessibilityLabel="置底层"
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
                    <DiySendToBackIcon size={scaleSize(18)} color={actionColor} />
                    </Pressable>
                  ) : null}

                  <Pressable
                    key="delete-layer"
                    accessibilityRole="button"
                    accessibilityLabel="删除图层"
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
                    <DiyRemoveCircleIcon size={scaleSize(18)} color={actionColor} />
                  </Pressable>
                  </View>
                ) : null}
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
