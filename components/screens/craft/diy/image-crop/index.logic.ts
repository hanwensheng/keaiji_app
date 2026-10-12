import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, type LayoutChangeEvent } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Gesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  applyAspectRatioToCropRect, clampCropRect, createCenteredCropRect,
  mapCropRectToImage, moveCropRect, resizeCropRect,
  type DiyCropFrame, type DiyCropHandle, type DiyCropRect,
} from '@/features/diy/image/crop-utils';
import { DIY_ELEMENT_LIMIT_MESSAGE, DIY_MAX_TOTAL_ELEMENTS } from '@/features/diy/document/constants';
import { canAddDiyElement } from '@/features/diy/document/queries';
import type { DiySceneKey } from '@/features/diy/document/types';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { pickFirstParam } from '@/utils/route-params';
import { addImageAssetToDraft, loadDiyDraft, storePendingCutoutAsset, SaveFormat, manipulateAsync } from './index.api';
import type { CropPreset, DiyImageCropRouteParams } from './index.type';

/** 裁剪比例与顺序保持旧页配置，默认自由裁剪。 */
export const CROP_PRESETS: CropPreset[] = [
  { key: 'free', label: '自由', aspectRatio: null },
  { key: '4:3', label: '4:3', aspectRatio: 4 / 3 },
  { key: '9:16', label: '9:16', aspectRatio: 9 / 16 },
  { key: '1:1', label: '1:1', aspectRatio: 1 },
];

/**
 * 解析数字型路由参数。
 */
function getNumberParam(value?: string | string[]) {
  const raw = pickFirstParam(value);
  const nextValue = Number(raw);
  return Number.isFinite(nextValue) && nextValue > 0 ? nextValue : 0;
}

/**
 * 生成裁剪结果文件名。
 */
function createCroppedFileName(fileName: string) {
  const normalizedName = fileName.trim() || '图片';
  const strippedName = normalizedName.replace(/\.[a-zA-Z0-9]+$/, '');
  return `${strippedName}-crop.png`;
}

/**
 * 模拟抠图结果文件名。
 */
function createCutoutFileName(fileName: string) {
  const normalizedName = fileName.trim() || '抠图';
  const strippedName = normalizedName.replace(/\.[a-zA-Z0-9]+$/, '');
  return `${strippedName}-cutout.png`;
}

/** 裁剪页操作编排；使用新领域几何工具与草稿 API，保持写回和返回时序。 */
export function useDiyImageCropLogic() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { scaleSize, height } = useDesignScale();
  const bottomSafeSpacing = useBottomSafeSpacing({ minimum: scaleSize(24) });
  const params = useLocalSearchParams<DiyImageCropRouteParams>();
  const draftId = pickFirstParam(params.draftId);
  const modelName = pickFirstParam(params.model);
  const brandName = pickFirstParam(params.brand);
  const sceneKey = (pickFirstParam(params.scene) as DiySceneKey | undefined) ?? 'background';
  const mode = pickFirstParam(params.mode) === 'cutout' ? 'cutout' : 'image';
  const imageUri = pickFirstParam(params.imageUri);
  const fileName = pickFirstParam(params.fileName) ?? '图片';
  const croppedFileName = useMemo(() => createCroppedFileName(fileName), [fileName]);
  const cutoutFileName = useMemo(() => createCutoutFileName(fileName), [fileName]);
  const initialImageWidth = getNumberParam(params.imageWidth);
  const initialImageHeight = getNumberParam(params.imageHeight);
  const [sourceSize, setSourceSize] = useState({
    width: initialImageWidth,
    height: initialImageHeight,
  });
  const [stageSize, setStageSize] = useState<DiyCropFrame>({
    width: 0,
    height: 0,
  });
  const [activePresetKey, setActivePresetKey] = useState<CropPreset['key']>('free');
  const [cropRect, setCropRect] = useState<DiyCropRect | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const cropRectRef = useRef<DiyCropRect | null>(null);
  const gestureStartRectRef = useRef<DiyCropRect | null>(null);

  useEffect(() => {
    cropRectRef.current = cropRect;
  }, [cropRect]);

  /**
   * 当相册返回的宽高缺失时，兜底读取文件真实尺寸。
   */
  useEffect(() => {
    if (!imageUri || sourceSize.width > 0 || sourceSize.height > 0) {
      return;
    }

    let cancelled = false;
    Image.getSize(
      imageUri,
      (resolvedWidth, resolvedHeight) => {
        if (cancelled) {
          return;
        }

        setSourceSize({
          width: resolvedWidth,
          height: resolvedHeight,
        });
      },
      () => {
        if (cancelled) {
          return;
        }

        Alert.alert('提示', '读取图片尺寸失败，请重新选择图片。', [
          {
            text: '知道了',
            onPress: () => router.back(),
          },
        ]);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [imageUri, router, sourceSize.height, sourceSize.width]);

  const activePreset = useMemo(() => {
    return CROP_PRESETS.find((item) => item.key === activePresetKey) ?? CROP_PRESETS[0];
  }, [activePresetKey]);

  const displayFrame = useMemo(() => {
    if (!stageSize.width || !stageSize.height || !sourceSize.width || !sourceSize.height) {
      return null;
    }

    const scale = Math.min(stageSize.width / sourceSize.width, stageSize.height / sourceSize.height);

    return {
      width: sourceSize.width * scale,
      height: sourceSize.height * scale,
    } satisfies DiyCropFrame;
  }, [sourceSize.height, sourceSize.width, stageSize.height, stageSize.width]);

  /**
   * 舞台尺寸变化后，重建或校正裁剪框。
   */
  useEffect(() => {
    if (!displayFrame) {
      return;
    }

    setCropRect((current) => {
      if (!current) {
        return createCenteredCropRect(displayFrame, activePreset.aspectRatio);
      }

      return applyAspectRatioToCropRect(
        clampCropRect(current, displayFrame),
        displayFrame,
        activePreset.aspectRatio
      );
    });
  }, [activePreset.aspectRatio, displayFrame]);

  /**
   * 根据拖拽类型构建对应手势处理器。
   */
  const createPanGesture = useCallback(
    (handle: DiyCropHandle) =>
      Gesture.Pan()
        .enabled(Boolean(displayFrame && cropRect))
        .minDistance(0)
        .runOnJS(true)
        .onStart(() => {
          gestureStartRectRef.current = cropRectRef.current;
        })
        .onUpdate((event) => {
          const snapshot = gestureStartRectRef.current;

          if (!snapshot || !displayFrame) {
            return;
          }

          const nextRect =
            handle === 'move'
              ? moveCropRect(snapshot, displayFrame, event.translationX, event.translationY)
              : resizeCropRect({
                  rect: snapshot,
                  frame: displayFrame,
                  handle,
                  dx: event.translationX,
                  dy: event.translationY,
                  aspectRatio: activePreset.aspectRatio,
                });

          setCropRect(nextRect);
        })
        .onFinalize(() => {
          gestureStartRectRef.current = null;
        }),
    [activePreset.aspectRatio, cropRect, displayFrame]
  );

  const moveGesture = useMemo(() => createPanGesture('move'), [createPanGesture]);
  const northWestGesture = useMemo(() => createPanGesture('nw'), [createPanGesture]);
  const northEastGesture = useMemo(() => createPanGesture('ne'), [createPanGesture]);
  const southWestGesture = useMemo(() => createPanGesture('sw'), [createPanGesture]);
  const southEastGesture = useMemo(() => createPanGesture('se'), [createPanGesture]);

  /**
   * 切换裁剪比例预设。
   */
  const handleSelectPreset = useCallback((presetKey: CropPreset['key']) => {
    setActivePresetKey(presetKey);
  }, []);

  /**
   * 记录图片舞台尺寸，用于计算图片在页面上的实际显示区域。
   */
  const handleStageLayout = useCallback((event: LayoutChangeEvent) => {
    const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
    setStageSize({
      width: nextWidth,
      height: nextHeight,
    });
  }, []);

  /**
   * 确认裁剪并回写到草稿。
   * 普通图片模式会直接入稿；抠图模式必须拿到后端抠图结果后再挂起确认。
   */
  const handleConfirm = useCallback(async () => {
    if (!draftId || !imageUri || !displayFrame || !cropRect || !sourceSize.width || !sourceSize.height) {
      Alert.alert('提示', '当前裁剪信息不完整，请重新选择图片。');
      return;
    }

    try {
      setIsSubmitting(true);
      const cropRegion = mapCropRectToImage({
        rect: cropRect,
        display: displayFrame,
        sourceWidth: sourceSize.width,
        sourceHeight: sourceSize.height,
      });
      // 普通图片裁剪长边超过 2000px 时沿用旧页缩放和 JPEG 压缩；抠图保留原尺寸。
      const SMART_MAX_EDGE = 2000;
      const longEdge = Math.max(cropRegion.width, cropRegion.height);
      const shouldDownsample = mode !== 'cutout' && longEdge > SMART_MAX_EDGE;
      const downsampleRatio = shouldDownsample ? SMART_MAX_EDGE / longEdge : 1;
      const cropActions = shouldDownsample
        ? [
            { crop: cropRegion },
            {
              resize: {
                width: Math.round(cropRegion.width * downsampleRatio),
                height: Math.round(cropRegion.height * downsampleRatio),
              },
            },
          ]
        : [{ crop: cropRegion }];
      const result = await manipulateAsync(
        imageUri,
        cropActions,
        {
          compress: shouldDownsample ? 0.85 : 1,
          format: shouldDownsample ? SaveFormat.JPEG : SaveFormat.PNG,
        }
      );

      await new Promise((resolve) => setTimeout(resolve, 120));

      if (mode === 'cutout') {
        const savedCutout = await storePendingCutoutAsset({
          draftId,
          scene: sceneKey,
          name: fileName,
          asset: {
            uri: result.uri,
            width: result.width,
            height: result.height,
            fileName: cutoutFileName,
            mimeType: 'image/png',
            source: 'generated',
            kind: 'cutout-result',
          },
        });

        if (!savedCutout?.asset.remoteUri) {
          throw new Error('抠图失败，请稍后重试。');
        }

        router.back();
        return;
      }

      const latestDraft = await loadDiyDraft(draftId);

      if (!latestDraft || !canAddDiyElement(latestDraft, DIY_MAX_TOTAL_ELEMENTS)) {
        throw new Error(DIY_ELEMENT_LIMIT_MESSAGE);
      }

      const savedResult = await addImageAssetToDraft({
        draftId,
        scene: sceneKey,
        name: fileName,
        type: 'image',
        kind: 'editor-image',
        asset: {
          uri: result.uri,
          width: result.width,
          height: result.height,
          fileName: croppedFileName,
          mimeType: 'image/png',
          source: 'generated',
          kind: 'editor-image',
        },
      });

      if (!savedResult) {
        throw new Error('save crop result failed');
      }

      router.back();
    } catch (error) {
      const message =
        error instanceof Error && error.message.trim()
          ? error.message
        : mode === 'cutout'
          ? '抠图失败，请稍后重试。'
          : '图片裁剪或写入草稿失败，请稍后重试。';
      Alert.alert(mode === 'cutout' ? '抠图失败' : '裁剪失败', message);
    } finally {
      setIsSubmitting(false);
    }
  }, [
    cropRect,
    displayFrame,
    draftId,
    fileName,
    imageUri,
    croppedFileName,
    cutoutFileName,
    mode,
    router,
    sceneKey,
    sourceSize.height,
    sourceSize.width,
  ]);

  const stageHeight = Math.max(scaleSize(220), height - insets.top - bottomSafeSpacing - scaleSize(220));
  const hasReadyState = Boolean(imageUri && displayFrame && cropRect);

  return {
    router,
    insets,
    scaleSize,
    bottomSafeSpacing,
    brandName,
    modelName,
    mode,
    imageUri,
    activePresetKey,
    cropRect,
    isSubmitting,
    displayFrame,
    moveGesture,
    northWestGesture,
    northEastGesture,
    southWestGesture,
    southEastGesture,
    handleSelectPreset,
    handleStageLayout,
    handleConfirm,
    stageHeight,
    hasReadyState,
  };
}
