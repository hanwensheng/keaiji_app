import { deleteFileIfExists, IS_WEB } from "@/utils/file-system";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SaveFormat, manipulateAsync } from "expo-image-manipulator";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DiyBackIcon } from "@/components/diy-editor/diy-editor-icons";
import {
  applyAspectRatioToCropRect,
  clampCropRect,
  createCenteredCropRect,
  mapCropRectToImage,
  moveCropRect,
  resizeCropRect,
  type DiyCropFrame,
  type DiyCropHandle,
  type DiyCropRect,
} from "@/features/diy/image/crop-utils";
import { addImageAssetToDraft, loadDiyDraft } from "@/features/diy/draft";
import {
  DIY_ELEMENT_LIMIT_MESSAGE,
  DIY_MAX_TOTAL_ELEMENTS,
} from "@/features/diy/document/constants";
import { canAddDiyElement } from "@/features/diy/document/queries";
import type { DiySceneKey } from "@/features/diy/document/types";
import { useBottomSafeSpacing } from "@/hooks/use-bottom-safe-spacing";
import { useDesignScale } from "@/hooks/use-design-scale";
import { pickFirstParam } from "@/utils/route-params";

type CropPreset = {
  /** 预设 key。 */
  key: "free" | "4:3" | "9:16" | "1:1";
  /** 展示名称。 */
  label: string;
  /** 固定比例。 */
  aspectRatio: number | null;
};

const CROP_PRESETS: CropPreset[] = [
  { key: "free", label: "自由", aspectRatio: null },
  { key: "4:3", label: "4:3", aspectRatio: 4 / 3 },
  { key: "9:16", label: "9:16", aspectRatio: 9 / 16 },
  { key: "1:1", label: "1:1", aspectRatio: 1 },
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
  const normalizedName = fileName.trim() || "图片";
  const strippedName = normalizedName.replace(/\.[a-zA-Z0-9]+$/, "");
  return `${strippedName}-crop.png`;
}

/**
 * DIY 图片裁剪页。
 * 用于承接相册选图后的项目自定义裁剪步骤，确认后再把结果写回草稿。
 */
export function DiyImageCropScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { scaleSize, height } = useDesignScale();
  const bottomSafeSpacing = useBottomSafeSpacing({ minimum: scaleSize(24) });
  const params = useLocalSearchParams<{
    draftId?: string | string[];
    model?: string | string[];
    brand?: string | string[];
    scene?: string | string[];
    imageUri?: string | string[];
    imageWidth?: string | string[];
    imageHeight?: string | string[];
    fileName?: string | string[];
    mimeType?: string | string[];
  }>();
  const draftId = pickFirstParam(params.draftId);
  const modelName = pickFirstParam(params.model);
  const brandName = pickFirstParam(params.brand);
  const sceneKey =
    (pickFirstParam(params.scene) as DiySceneKey | undefined) ?? "background";
  const imageUri = pickFirstParam(params.imageUri);
  const fileName = pickFirstParam(params.fileName) ?? "图片";
  const croppedFileName = useMemo(
    () => createCroppedFileName(fileName),
    [fileName],
  );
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
  const [activePresetKey, setActivePresetKey] =
    useState<CropPreset["key"]>("free");
  const [cropRect, setCropRect] = useState<DiyCropRect | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // 原生裁剪不可撤销；同步锁阻止同帧重复提交，来源身份阻止离开后的晚到写回。
  const submittingRef = useRef(false);
  const mountedRef = useRef(false);
  const sourceKey = JSON.stringify([draftId, imageUri]);
  const sourceKeyRef = useRef(sourceKey);
  sourceKeyRef.current = sourceKey;
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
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

        Alert.alert("提示", "读取图片尺寸失败，请重新选择图片。", [
          {
            text: "知道了",
            onPress: () => router.back(),
          },
        ]);
      },
    );

    return () => {
      cancelled = true;
    };
  }, [imageUri, router, sourceSize.height, sourceSize.width]);

  const activePreset = useMemo(() => {
    return (
      CROP_PRESETS.find((item) => item.key === activePresetKey) ??
      CROP_PRESETS[0]
    );
  }, [activePresetKey]);

  const displayFrame = useMemo(() => {
    if (
      !stageSize.width ||
      !stageSize.height ||
      !sourceSize.width ||
      !sourceSize.height
    ) {
      return null;
    }

    const scale = Math.min(
      stageSize.width / sourceSize.width,
      stageSize.height / sourceSize.height,
    );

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
        activePreset.aspectRatio,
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
            handle === "move"
              ? moveCropRect(
                  snapshot,
                  displayFrame,
                  event.translationX,
                  event.translationY,
                )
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
    [activePreset.aspectRatio, cropRect, displayFrame],
  );

  const moveGesture = useMemo(
    () => createPanGesture("move"),
    [createPanGesture],
  );
  const northWestGesture = useMemo(
    () => createPanGesture("nw"),
    [createPanGesture],
  );
  const northEastGesture = useMemo(
    () => createPanGesture("ne"),
    [createPanGesture],
  );
  const southWestGesture = useMemo(
    () => createPanGesture("sw"),
    [createPanGesture],
  );
  const southEastGesture = useMemo(
    () => createPanGesture("se"),
    [createPanGesture],
  );

  /**
   * 切换裁剪比例预设。
   */
  const handleSelectPreset = useCallback((presetKey: CropPreset["key"]) => {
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
   * 裁剪后的普通图片直接写入草稿，不再提供独立抠图库入口。
   */
  const handleConfirm = useCallback(async () => {
    if (submittingRef.current || !mountedRef.current) return;
    if (
      !draftId ||
      !imageUri ||
      !displayFrame ||
      !cropRect ||
      !sourceSize.width ||
      !sourceSize.height
    ) {
      Alert.alert("提示", "当前裁剪信息不完整，请重新选择图片。");
      return;
    }

    submittingRef.current = true;
    const isCurrent = () =>
      mountedRef.current && sourceKeyRef.current === sourceKey;
    let generatedUri: string | undefined;
    try {
      setIsSubmitting(true);
      const cropRegion = mapCropRectToImage({
        rect: cropRect,
        display: displayFrame,
        sourceWidth: sourceSize.width,
        sourceHeight: sourceSize.height,
      });
      // Smart compression for image mode: resize + JPEG when the cropped area
      // exceeds 2000px on the long edge to avoid oversized PNGs entering the draft.
      const SMART_MAX_EDGE = 2000;
      const longEdge = Math.max(cropRegion.width, cropRegion.height);
      const shouldDownsample = longEdge > SMART_MAX_EDGE;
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
      const result = await manipulateAsync(imageUri, cropActions, {
        compress: shouldDownsample ? 0.85 : 1,
        format: shouldDownsample ? SaveFormat.JPEG : SaveFormat.PNG,
      });

      generatedUri = result.uri;
      if (!isCurrent()) return;
      await new Promise((resolve) => setTimeout(resolve, 120));
      if (!isCurrent()) return;

      const latestDraft = await loadDiyDraft(draftId);
      if (!isCurrent()) return;

      if (
        !latestDraft ||
        !canAddDiyElement(latestDraft, DIY_MAX_TOTAL_ELEMENTS)
      ) {
        throw new Error(DIY_ELEMENT_LIMIT_MESSAGE);
      }

      const savedResult = await addImageAssetToDraft({
        draftId,
        scene: sceneKey,
        name: fileName,
        type: "image",
        kind: "editor-image",
        isCancelled: () => !isCurrent(),
        asset: {
          uri: result.uri,
          width: result.width,
          height: result.height,
          fileName: croppedFileName,
          mimeType: "image/png",
          source: "generated",
          kind: "editor-image",
        },
      });

      if (!isCurrent()) return;
      if (!savedResult) {
        throw new Error("保存裁剪结果失败，请稍后重试。");
      }

      router.back();
    } catch (error) {
      if (!isCurrent()) return;
      const message =
        error instanceof Error && error.message.trim()
          ? error.message
          : "图片裁剪或写入草稿失败，请稍后重试。";
      Alert.alert("裁剪失败", message);
    } finally {
      submittingRef.current = false;
      // 只删除本次裁剪生成的临时源；仓储已复制的草稿文件和原始选图不在清理范围。
      if (
        !IS_WEB &&
        generatedUri?.startsWith("file://") &&
        generatedUri !== imageUri
      ) {
        try {
          deleteFileIfExists(generatedUri);
        } catch (error) {
          console.warn("DIY 清理裁剪临时图失败", error);
        }
      }
      if (mountedRef.current) setIsSubmitting(false);
    }
  }, [
    cropRect,
    displayFrame,
    draftId,
    fileName,
    imageUri,
    croppedFileName,
    router,
    sceneKey,
    sourceKey,
    sourceSize.height,
    sourceSize.width,
  ]);

  const stageHeight = Math.max(
    scaleSize(220),
    height - insets.top - bottomSafeSpacing - scaleSize(220),
  );
  const hasReadyState = Boolean(imageUri && displayFrame && cropRect);

  return (
    <View style={{ flex: 1, backgroundColor: "#111111" }}>
      <View
        style={{
          paddingTop: insets.top,
          paddingHorizontal: scaleSize(16),
          backgroundColor: "#111111",
        }}
      >
        <View
          style={{
            height: scaleSize(44),
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Pressable
            accessibilityRole="button"
            hitSlop={12}
            onPress={() => router.back()}
            style={{
              width: scaleSize(36),
              height: scaleSize(36),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <DiyBackIcon size={scaleSize(24)} color="#FFFFFF" />
          </Pressable>

          <View style={{ flex: 1, paddingHorizontal: scaleSize(12) }}>
            <Text
              numberOfLines={1}
              style={{
                color: "#FFFFFF",
                fontSize: scaleSize(16),
                fontWeight: "600",
                textAlign: "center",
              }}
            >
              裁剪图片
            </Text>
            <Text
              numberOfLines={1}
              style={{
                marginTop: scaleSize(2),
                color: "rgba(255,255,255,0.64)",
                fontSize: scaleSize(11),
                textAlign: "center",
              }}
            >
              {brandName
                ? `${brandName} ${modelName ?? ""}`.trim()
                : (modelName ?? "选择图案")}
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={!hasReadyState || isSubmitting}
            hitSlop={12}
            onPress={() => {
              void handleConfirm();
            }}
            style={{
              minWidth: scaleSize(48),
              height: scaleSize(32),
              borderRadius: scaleSize(16),
              backgroundColor: hasReadyState
                ? "#FFFFFF"
                : "rgba(255,255,255,0.18)",
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: scaleSize(12),
            }}
          >
            {isSubmitting ? (
              <ActivityIndicator size="small" color="#222222" />
            ) : (
              <Text
                style={{
                  color: hasReadyState ? "#222222" : "rgba(255,255,255,0.68)",
                  fontSize: scaleSize(13),
                  fontWeight: "600",
                }}
              >
                确认
              </Text>
            )}
          </Pressable>
        </View>
      </View>

      <View
        style={{
          flex: 1,
          paddingHorizontal: scaleSize(20),
          paddingTop: scaleSize(18),
          paddingBottom: bottomSafeSpacing,
          justifyContent: "space-between",
        }}
      >
        <View
          onLayout={handleStageLayout}
          style={{
            flex: 1,
            minHeight: stageHeight,
            borderRadius: scaleSize(24),
            backgroundColor: "#1B1B1B",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          {imageUri && displayFrame && cropRect ? (
            <View
              style={{
                width: displayFrame.width,
                height: displayFrame.height,
                position: "relative",
              }}
            >
              <Image
                source={{ uri: imageUri }}
                resizeMode="contain"
                style={{
                  width: displayFrame.width,
                  height: displayFrame.height,
                }}
              />

              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  width: displayFrame.width,
                  height: cropRect.y,
                  backgroundColor: "rgba(0,0,0,0.52)",
                }}
              />
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: 0,
                  top: cropRect.y + cropRect.height,
                  width: displayFrame.width,
                  height: Math.max(
                    0,
                    displayFrame.height - cropRect.y - cropRect.height,
                  ),
                  backgroundColor: "rgba(0,0,0,0.52)",
                }}
              />
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: 0,
                  top: cropRect.y,
                  width: cropRect.x,
                  height: cropRect.height,
                  backgroundColor: "rgba(0,0,0,0.52)",
                }}
              />
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: cropRect.x + cropRect.width,
                  top: cropRect.y,
                  width: Math.max(
                    0,
                    displayFrame.width - cropRect.x - cropRect.width,
                  ),
                  height: cropRect.height,
                  backgroundColor: "rgba(0,0,0,0.52)",
                }}
              />

              <GestureDetector gesture={moveGesture}>
                <View
                  style={{
                    position: "absolute",
                    left: cropRect.x,
                    top: cropRect.y,
                    width: cropRect.width,
                    height: cropRect.height,
                    borderRadius: scaleSize(14),
                    borderWidth: scaleSize(2),
                    borderColor: "#FFFFFF",
                    backgroundColor: "transparent",
                    // Keep the rule-of-thirds guides inside the draggable crop frame.
                    overflow: "hidden",
                  }}
                >
                  <View
                    pointerEvents="none"
                    style={{
                      position: "absolute",
                      left: cropRect.width / 3,
                      top: 0,
                      bottom: 0,
                      width: 1,
                      backgroundColor: "rgba(255,255,255,0.36)",
                    }}
                  />
                  <View
                    pointerEvents="none"
                    style={{
                      position: "absolute",
                      left: (cropRect.width / 3) * 2,
                      top: 0,
                      bottom: 0,
                      width: 1,
                      backgroundColor: "rgba(255,255,255,0.36)",
                    }}
                  />
                  <View
                    pointerEvents="none"
                    style={{
                      position: "absolute",
                      top: cropRect.height / 3,
                      left: 0,
                      right: 0,
                      height: 1,
                      backgroundColor: "rgba(255,255,255,0.36)",
                    }}
                  />
                  <View
                    pointerEvents="none"
                    style={{
                      position: "absolute",
                      top: (cropRect.height / 3) * 2,
                      left: 0,
                      right: 0,
                      height: 1,
                      backgroundColor: "rgba(255,255,255,0.36)",
                    }}
                  />
                </View>
              </GestureDetector>

              {(
                [
                  {
                    key: "nw",
                    left: cropRect.x,
                    top: cropRect.y,
                    gesture: northWestGesture,
                  },
                  {
                    key: "ne",
                    left: cropRect.x + cropRect.width,
                    top: cropRect.y,
                    gesture: northEastGesture,
                  },
                  {
                    key: "sw",
                    left: cropRect.x,
                    top: cropRect.y + cropRect.height,
                    gesture: southWestGesture,
                  },
                  {
                    key: "se",
                    left: cropRect.x + cropRect.width,
                    top: cropRect.y + cropRect.height,
                    gesture: southEastGesture,
                  },
                ] as const
              ).map((handle) => (
                <GestureDetector key={handle.key} gesture={handle.gesture}>
                  <View
                    style={{
                      position: "absolute",
                      left: handle.left - scaleSize(12),
                      top: handle.top - scaleSize(12),
                      width: scaleSize(24),
                      height: scaleSize(24),
                      borderRadius: scaleSize(12),
                      backgroundColor: "#FFFFFF",
                      borderWidth: 1,
                      borderColor: "#222222",
                    }}
                  />
                </GestureDetector>
              ))}
            </View>
          ) : (
            <View style={{ alignItems: "center", justifyContent: "center" }}>
              <ActivityIndicator size="small" color="#FFFFFF" />
              <Text
                style={{
                  marginTop: scaleSize(10),
                  color: "rgba(255,255,255,0.72)",
                  fontSize: scaleSize(13),
                }}
              >
                正在准备裁剪画布...
              </Text>
            </View>
          )}
        </View>

        <View
          style={{
            marginTop: scaleSize(18),
            paddingHorizontal: scaleSize(8),
          }}
        >
          <View
            style={{
              marginTop: scaleSize(6),
              flexDirection: "row",
              justifyContent: "space-between",
              gap: scaleSize(10),
            }}
          >
            {CROP_PRESETS.map((preset) => {
              const active = preset.key === activePresetKey;

              return (
                <Pressable
                  key={preset.key}
                  onPress={() => handleSelectPreset(preset.key)}
                  style={{
                    flex: 1,
                    height: scaleSize(40),
                    borderRadius: scaleSize(20),
                    backgroundColor: active
                      ? "#FFFFFF"
                      : "rgba(255,255,255,0.1)",
                    alignItems: "center",
                    justifyContent: "center",
                    borderWidth: 1,
                    borderColor: active ? "#FFFFFF" : "rgba(255,255,255,0.16)",
                  }}
                >
                  <Text
                    style={{
                      color: active ? "#222222" : "#FFFFFF",
                      fontSize: scaleSize(13),
                      fontWeight: active ? "600" : "400",
                    }}
                  >
                    {preset.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </View>
  );
}
