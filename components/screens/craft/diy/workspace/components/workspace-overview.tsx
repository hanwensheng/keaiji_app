import { OverviewDesignPlaceholder } from "./overview-design-placeholder";
import { claimDiyDraftPreview } from "@/features/diy/image/draft-preview-warmup";
import { createPreviewExportVersion } from "@/features/diy/export/snapshot";
import { resolveCachedDeviceAssetUri } from "@/features/app-cache/model-cache";
import {
  resolveDiyLineArtInnerClip,
  toLineArtPreviewUri,
} from "@/features/diy/image/line-art-inner-clip";
import type { DiyEditorOverviewProps } from "../index.type";

import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Pressable, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DIY_CANVAS_HEIGHT } from "@/features/diy/document/constants";
import type { DiyDraft, DiySceneKey } from "@/features/diy/document/types";
import {
  hasDiyPreviewContent,
  shouldShowDiyRingLayer,
} from "@/features/diy/document/queries";
import { useBottomSafeSpacing } from "@/hooks/use-bottom-safe-spacing";
import { useDesignScale } from "@/hooks/use-design-scale";
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";

import { DiyEditorCanvas } from "@/components/diy-canvas/canvas";
import { DiyBackIcon } from "@/components/diy-editor/diy-editor-icons";
import { useAccountProfile } from "@/features/account";
import { useRouter } from "expo-router";
import { useCurrentRouteReturnTo } from "@/hooks/use-current-route-return-to";

const VIEW_360_ICON = require("@/assets/images/ui/diy-editor/view-360.png");
const UPLOAD_ICON = require("@/assets/images/ui/diy-editor/upload.png");
const NEXT_ICON = require("@/assets/images/ui/diy-editor/next.png");
const DUAL_HEADER_HEIGHT = 44;
const DUAL_HEADER_ACTIVE_TITLE_CENTER_X = 116;
const DUAL_HEADER_INACTIVE_TITLE_CENTER_X = 263.5;

/**
 * 将 #RRGGBB(/#RRGGBBAA) 颜色转换为带透明度的 rgba，解析失败时原样返回。
 * 8 位输入自带 Alpha 通道时，与目标透明度相乘合并(叠加透明化)。
 */
function withAlpha(color: string, alpha: number) {
  const hex = color.replace("#", "");

  if (hex.length === 6 || hex.length === 8) {
    const red = parseInt(hex.slice(0, 2), 16);
    const green = parseInt(hex.slice(2, 4), 16);
    const blue = parseInt(hex.slice(4, 6), 16);

    if (![red, green, blue].some((value) => Number.isNaN(value))) {
      const embeddedAlpha =
        hex.length === 8 ? parseInt(hex.slice(6, 8), 16) : NaN;
      const mergedAlpha = Number.isNaN(embeddedAlpha)
        ? alpha
        : (embeddedAlpha / 255) * alpha;

      return `rgba(${red}, ${green}, ${blue}, ${mergedAlpha})`;
    }
  }

  return color;
}

/** 总览视图参数由工作区统一定义。 */

function hasVisibleContent(draft: DiyDraft, scene: DiySceneKey) {
  return draft.scenes[scene].elements.some((element) => element.visible);
}

export const DiyEditorOverview = memo(function DiyEditorOverview({
  draft,
  mode,
  assetUriMap,
  fontsReady,
  submitting,
  previewing,
  onBack,
  onSelectScene,
  onEdit,
  onUpload,
  onPreview,
  onSwitchColorVariant,
  onNext,
  onSubmit,
}: DiyEditorOverviewProps) {
  useEffect(() => {
    claimDiyDraftPreview(draft.draftId);
  }, [draft.draftId]);
  const lineImageUri = draft.product.caseLineImageUri;
  useEffect(() => {
    if (!lineImageUri) return;
    // 总览展示期间预热精调轮廓，进入编辑时复用已有解析任务/结果。
    const uri = toLineArtPreviewUri(lineImageUri);
    void resolveCachedDeviceAssetUri(uri, {
      strategy: "fast",
      priority: "high",
    }).then((cached) => resolveDiyLineArtInnerClip(cached || uri, uri));
  }, [lineImageUri]);
  const { scaleSize } = useDesignScale();
  const insets = useSafeAreaInsets();

  const router = useRouter();
  const { profile } = useAccountProfile();
  const currentReturnTo = useCurrentRouteReturnTo();
  const bottomSpacing = useBottomSafeSpacing({ minimum: scaleSize(34) });
  const [sourceSheetVisible, setSourceSheetVisible] = useState(false);
  const [pendingUploadSource, setPendingUploadSource] = useState<
    "camera" | "library" | null
  >(null);
  const activeScene = mode === "single" ? "foreground" : draft.activeScene;
  const hasCurrentContent = hasVisibleContent(draft, activeScene);
  const hasBackground = hasVisibleContent(draft, "background");
  const hasForeground = hasVisibleContent(draft, "foreground");
  const shouldShowRingLayer = shouldShowDiyRingLayer(draft);
  const previewDisabled =
    previewing ||
    !hasDiyPreviewContent(mode, {
      hasBackgroundContent: hasBackground,
      hasForegroundContent: hasForeground,
    });
  const primaryDisabled =
    mode === "dual" && activeScene === "background"
      ? !hasBackground
      : !hasCurrentContent && mode === "single";
  const phoneWidth = scaleSize(231);
  const phoneHeight = scaleSize(475);
  const canvasScale = phoneWidth / scaleSize(220);
  // 画布按宽度等比缩放后的实际高度(220×460 → 231 宽时约 483)，略大于固定容器高度(475)。
  // 手势横带与图片均以该高度为准，保证图片底部、横带底部、圆点基准三者对齐。
  const canvasRenderHeight = scaleSize(DIY_CANVAS_HEIGHT) * canvasScale;
  const readyKey = JSON.stringify([
    createPreviewExportVersion(draft),
    activeScene,
    phoneWidth,
    canvasRenderHeight,
  ]);
  const [canvasReadyKey, setCanvasReadyKey] = useState<string>();
  const handleCanvasReady = useCallback(
    (ready: boolean) => {
      if (ready) setCanvasReadyKey(readyKey);
      else setCanvasReadyKey(undefined);
    },
    [readyKey],
  );

  /**
   * 机型颜色变体(modelImgList)轮播。
   * 仅在设计内容为空(背景场景未上传图片)时展示与切换；
   * 每个变体整套切换底图/镜头图/3D 模型，用户图层不受影响。
   */
  const colorVariants = useMemo(
    () => draft.product.colorVariants ?? [],
    [draft.product.colorVariants],
  );
  const activeColorVariantId = draft.product.activeColorVariantId;
  const canSwitchColorVariant =
    colorVariants.length > 1 &&
    !hasCurrentContent &&
    (mode === "single" || activeScene === "background");
  const activeColorVariantIndex = useMemo(() => {
    const index = colorVariants.findIndex(
      (item) => item.id === activeColorVariantId,
    );
    return index >= 0 ? index : 0;
  }, [colorVariants, activeColorVariantId]);

  const handleColorSwipe = useCallback(
    (translationX: number) => {
      if (!canSwitchColorVariant || Math.abs(translationX) < 40) {
        return;
      }

      // 环形轮播：滑到最后一个继续滑回到第一个，第一个向前滑跳到最后一个。
      const count = colorVariants.length;

      if (count === 0) {
        return;
      }

      const step = translationX < 0 ? 1 : -1;
      const nextIndex = (activeColorVariantIndex + step + count) % count;
      const nextVariant = colorVariants[nextIndex];

      if (nextVariant) {
        onSwitchColorVariant?.(nextVariant.id);
      }
    },
    [
      canSwitchColorVariant,
      activeColorVariantIndex,
      colorVariants,
      onSwitchColorVariant,
    ],
  );

  // 横向轻扫切换颜色；activeOffsetX 保证纵向滚动与点击上传不受影响，
  // 不可切换时整体禁用，避免影响上传按钮交互。
  const colorSwipeGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(canSwitchColorVariant)
        .runOnJS(true)
        .activeOffsetX([-20, 20])
        .onEnd((event) => {
          handleColorSwipe(event.translationX);
        }),
    [canSwitchColorVariant, handleColorSwipe],
  );

  const chooseSource = (source: "camera" | "library") => {
    setPendingUploadSource(source);
    setSourceSheetVisible(false);
  };

  const closeSourceSheet = () => {
    setPendingUploadSource(null);
    setSourceSheetVisible(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: "#F6F6F6" }}>
      <View
        pointerEvents="box-none"
        style={{
          paddingTop: insets.top,
          height:
            insets.top + scaleSize(mode === "dual" ? DUAL_HEADER_HEIGHT : 52),
          position: "relative",
          zIndex: 100,
          elevation: 100,
        }}
      >
        <Pressable
          onPress={onBack}
          hitSlop={12}
          style={{
            position: "absolute",
            left: scaleSize(12),
            top: insets.top + scaleSize(mode === "dual" ? 10 : 18),
            width: scaleSize(24),
            height: scaleSize(24),
            alignItems: "center",
            justifyContent: "center",
            zIndex: 101,
            elevation: 101,
          }}
        >
          <DiyBackIcon size={scaleSize(24)} />
        </Pressable>
        {mode === "dual" ? (
          <>
            {(["background", "foreground"] as const).map((scene, index) => {
              const active = scene === activeScene;
              const titleCenterX =
                index === 0
                  ? DUAL_HEADER_ACTIVE_TITLE_CENTER_X
                  : DUAL_HEADER_INACTIVE_TITLE_CENTER_X;

              return (
                <Pressable
                  key={scene}
                  onPress={() => onSelectScene(scene)}
                  style={{
                    position: "absolute",
                    left: scaleSize(titleCenterX - 60),
                    top: insets.top,
                    width: scaleSize(120),
                    height: scaleSize(DUAL_HEADER_HEIGHT),
                    alignItems: "center",
                    justifyContent: "center",
                    zIndex: 101,
                    elevation: 101,
                  }}
                >
                  <Text
                    style={{
                      color: active ? "#15171E" : "#999999",
                      fontSize: scaleSize(active ? 16 : 14),
                      fontWeight: active ? "500" : "400",
                      textAlign: "center",
                    }}
                  >
                    {index + 1}. 设计
                    {scene === "background" ? "背景图" : "前景图"}
                  </Text>
                </Pressable>
              );
            })}
            <Image
              source={NEXT_ICON}
              style={{
                position: "absolute",
                left: scaleSize(185),
                top: insets.top + scaleSize(14),
                width: scaleSize(16),
                height: scaleSize(16),
              }}
            />
            <View
              style={{
                position: "absolute",
                left: scaleSize(71),
                top: insets.top + scaleSize(42),
                width: scaleSize(91),
                height: scaleSize(2),
                borderRadius: scaleSize(2),
                backgroundColor: "#222222",
                opacity: activeScene === "background" ? 1 : 0,
              }}
            />
            <View
              style={{
                position: "absolute",
                left: scaleSize(219),
                top: insets.top + scaleSize(42),
                width: scaleSize(91),
                height: scaleSize(2),
                borderRadius: scaleSize(2),
                backgroundColor: "#222222",
                opacity: activeScene === "foreground" ? 1 : 0,
              }}
            />
          </>
        ) : (
          <Text
            style={{
              textAlign: "center",
              marginTop: scaleSize(15),
              color: "#15171E",
              fontSize: scaleSize(16),
              fontWeight: "500",
            }}
          >
            设计图案
          </Text>
        )}
      </View>

      <View style={{ flex: 1, alignItems: "center", zIndex: 1 }}>
        {/* 手势区域宽度撑满屏幕、高度与图片可见高度一致(含画布等比缩放溢出)：
            图片内外水平滑动均可切换颜色 */}
        <GestureDetector gesture={colorSwipeGesture}>
          <View
            style={{
              marginTop: scaleSize(40),
              width: "100%",
              height: canvasRenderHeight,
              alignItems: "center",
            }}
          >
            <View style={{ width: phoneWidth, height: phoneHeight }}>
              <DiyEditorCanvas
                onRenderReadyChange={handleCanvasReady}
                backgroundScene={draft.scenes.background}
                foregroundScene={draft.scenes.foreground}
                assetUriMap={assetUriMap}
                onPressElement={() => undefined}
                onPressEmpty={() => undefined}
                onBeginGesture={() => undefined}
                onUpdateTransform={() => undefined}
                onFinishGesture={() => undefined}
                displayScale={canvasScale}
                interactionWidth={phoneWidth}
                interactionHeight={phoneHeight}
                interactiveSceneKey={undefined}
                showBackgroundLayer={mode === "dual"}
                showForegroundLayer={
                  mode === "single" || activeScene === "foreground"
                }
                showRingLayer={shouldShowRingLayer}
                ringAboveForeground={mode === "single"}
                backgroundLayerOpacity={1}
                showCaseOverlay
                caseBaseImageUri={draft.product.caseBaseImageUri}
                caseBackImageUri={draft.product.caseBackImageUri}
                caseRingImageUri={draft.product.caseRingImageUri}
                caseMaskImageUri={draft.product.caseMaskImageUri}
              />
              {hasBackground || hasForeground ? (
                <OverviewDesignPlaceholder
                  key={readyKey}
                  draft={draft}
                  width={phoneWidth}
                  height={canvasRenderHeight}
                  ready={canvasReadyKey === readyKey && fontsReady}
                />
              ) : null}
              {!hasCurrentContent ? (
                <Pressable
                  onPress={() => {
                    if (profile && !profile?.isLoggedIn) {
                      router.push({
                        pathname: "/mine-login",
                        params: {
                          returnTo: currentReturnTo || "/mine",
                        },
                      });
                      return;
                    }
                    setSourceSheetVisible(true);
                  }}
                  style={{
                    position: "absolute",
                    left: "50%",
                    top: "57%",
                    marginLeft: scaleSize(-42.5),
                    marginTop: scaleSize(-42.5),
                    width: scaleSize(85),
                    height: scaleSize(85),
                    borderRadius: scaleSize(20),
                    borderWidth: 1,
                    borderStyle: "dashed",
                    borderColor: "rgba(28,28,30,0.3)",
                    backgroundColor: "#F6F6F6",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Image
                    source={UPLOAD_ICON}
                    style={{ width: scaleSize(24), height: scaleSize(24) }}
                  />
                  <Text
                    style={{
                      marginTop: scaleSize(6),
                      color: "#222222",
                      fontSize: scaleSize(12),
                    }}
                  >
                    上传前景图
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </GestureDetector>

        {/* 颜色圆点指示器：位于背景图可见底部下方 23px */}
        {canSwitchColorVariant ? (
          <View
            accessibilityLabel="机型颜色选择"
            style={{
              marginTop: scaleSize(23),
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: scaleSize(10),
            }}
          >
            {colorVariants.map((variant, index) => {
              const active = index === activeColorVariantIndex;
              const variantColor = variant.color || "#CCCCCC";

              return (
                <Pressable
                  key={variant.id}
                  accessibilityRole="button"
                  accessibilityLabel={`切换颜色 ${index + 1}`}
                  accessibilityState={{ selected: active }}
                  hitSlop={4}
                  onPress={() => onSwitchColorVariant?.(variant.id)}
                  style={{
                    width: scaleSize(20),
                    height: scaleSize(20),
                    borderRadius: scaleSize(10),
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: active ? "#E5F6EB" : "transparent",
                    borderWidth: active ? 1 : 0,
                    borderColor: "#77BE99",
                  }}
                >
                  <View
                    style={{
                      width: scaleSize(14),
                      height: scaleSize(14),
                      borderRadius: scaleSize(7),
                      backgroundColor: variantColor,
                      borderWidth: 1,
                      borderColor: withAlpha(variantColor, 0.7),
                    }}
                  />
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {canSwitchColorVariant ||
        !draft.product.caseModelGlbUri?.trim() ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="360°View"
            accessibilityState={{ disabled: previewDisabled }}
            onPress={onPreview}
            disabled={previewDisabled}
            style={{
              marginTop: scaleSize(40),
              width: scaleSize(170),
              height: scaleSize(46),
              borderRadius: scaleSize(23),
              borderWidth: 0.5,
              borderColor: "rgba(34,34,34,0.1)",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              opacity: previewDisabled ? 0.45 : 1,
            }}
          >
            {previewing ? (
              <ActivityIndicator size="small" color="#222222" />
            ) : (
              <>
                <Image
                  source={VIEW_360_ICON}
                  style={{ width: scaleSize(24), height: scaleSize(24) }}
                />
                <Text
                  style={{
                    marginLeft: scaleSize(7),
                    color: "#000000",
                    fontSize: scaleSize(12),
                  }}
                >
                  360°View
                </Text>
              </>
            )}
          </Pressable>
        )}
      </View>

      <View
        style={{
          paddingBottom: bottomSpacing,
          flexDirection: "row",
          justifyContent: "center",
          gap: scaleSize(15),
        }}
      >
        <Pressable
          onPress={onEdit}
          style={{
            width: scaleSize(100),
            height: scaleSize(50),
            borderRadius: scaleSize(25),
            borderWidth: 1,
            borderColor: "#1C1C1E",
            backgroundColor: "#FFFFFF",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              color: "#1C1C1E",
              fontSize: scaleSize(16),
              fontWeight: "500",
            }}
          >
            编辑
          </Text>
        </Pressable>
        <Pressable
          disabled={primaryDisabled || submitting}
          onPress={
            mode === "dual" && activeScene === "background" ? onNext : onSubmit
          }
          style={{
            width: scaleSize(220),
            height: scaleSize(50),
            borderRadius: scaleSize(25),
            backgroundColor: primaryDisabled ? "rgba(28,28,30,0.2)" : "#1C1C1E",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              color: "#FFFFFF",
              fontSize: scaleSize(16),
              fontWeight: "500",
            }}
          >
            {submitting
              ? "正在生成..."
              : mode === "dual" && activeScene === "background"
                ? "下一步"
                : "提交制作"}
          </Text>
        </Pressable>
      </View>

      <BottomSheetModal
        visible={sourceSheetVisible}
        onClose={closeSourceSheet}
        onAfterClose={() => {
          if (!pendingUploadSource) return;
          const source = pendingUploadSource;
          setPendingUploadSource(null);
          onUpload(source);
        }}
        sheetStyle={{
          borderTopLeftRadius: scaleSize(22),
          borderTopRightRadius: scaleSize(22),
          overflow: "hidden",
          backgroundColor: "#F6F6F6",
        }}
      >
        {(
          [
            { label: "拍摄", source: "camera" },
            { label: "从手机相册选择", source: "library" },
          ] as const
        ).map((item) => (
          <Pressable
            key={item.source}
            onPress={() => chooseSource(item.source)}
            style={{
              height: scaleSize(57),
              backgroundColor: "#FFFFFF",
              borderBottomWidth: 0.5,
              borderBottomColor: "#EEEEEE",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: "#15171E", fontSize: scaleSize(16) }}>
              {item.label}
            </Text>
          </Pressable>
        ))}
        <View style={{ height: scaleSize(10) }} />
        <Pressable
          onPress={closeSourceSheet}
          style={{
            height: scaleSize(56) + bottomSpacing,
            paddingBottom: bottomSpacing,
            backgroundColor: "#FFFFFF",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ color: "#15171E", fontSize: scaleSize(16) }}>
            取消
          </Text>
        </Pressable>
      </BottomSheetModal>
    </View>
  );
});
