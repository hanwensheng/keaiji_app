import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";

import { DIY_CANVAS_HEIGHT, DIY_CANVAS_WIDTH } from "@/features/diy-editor/constants";
import type { DiyDraft } from "@/features/diy-editor/types";
import { FACTORY_BLEED_EXPORT_PX } from "@/features/factory-composite/constants";
import { DiyEditorCanvas } from "@/components/diy-editor/diy-editor-canvas";
import { DiyEditorOverview } from "./components/workspace-overview";
import { DIY_EDITOR_MAX_SCALE, DIY_EDITOR_MIN_SCALE, DiyEditorRuler } from "@/components/diy-editor/diy-editor-ruler";
import { DiyBackIcon, DiyBringToFrontIcon, DiyFineEditorConfirmIcon, DiyFineEditorDeleteIcon, DiyTextColorIcon, DiyTextIcon } from "@/components/diy-editor/diy-editor-icons";
import { DiyEditorOpacitySlider } from "@/components/diy-editor/diy-editor-opacity-slider";
import { DiyMissingForegroundDialog } from "@/components/diy-editor/diy-missing-foreground-dialog";
import { DiyCutoutPanel, DiyCutoutResultSheet, DiyImagePanel } from "@/components/diy-editor/panels/diy-editor-panels";
import { ImageOutlineEditorSheet } from "@/components/screens/craft/diy-editor-workspace/outline/image-outline-editor-sheet";
import { TextColorEditorSheet } from "@/components/screens/craft/diy-editor-workspace/text/text-color-editor-sheet";
import { TextFontEditorSheet } from "@/components/screens/craft/diy-editor-workspace/text/text-font-editor-sheet";
import { TextKeyboardInput } from "@/components/screens/craft/diy-editor-workspace/text/text-keyboard-input";

import { FineEditorHeader } from './components/fine-editor-header';
import { FineEditorViewport } from './components/fine-editor-viewport';
import { DiyWorkspaceLayersPanel } from './components/layers-panel';
import { DiyLeaveConfirmSheet, DiySelectedImageCutoutDialog } from './components/workspace-dialogs';
import { useDiyWorkspaceLogic, FACTORY_EXPORT_BLEED_ENABLED, isFullBleedCoverImageElement, DIY_CANVAS_FRAME_TOP, DIY_OPACITY_SLIDER_LEFT, FINE_EDITOR_IMAGE_ICON, FINE_EDITOR_LAYERS_ICON } from './index.logic';
import type { DiyEditorWorkspaceProps } from './index.type';

/** 组合工作区视图；导出画布保持在精调裁剪容器外，不改变原生截图层级。 */
export function DiyEditorWorkspace({ mode }: DiyEditorWorkspaceProps) {
  const {
    router,
    scaleSize,
    insets,
    canvasRef,
    exportCanvasRef,
    exportTextureAtlasRef,
    selectedElementRef,
    fineEditorScaleBaselines,
    exportCanvasReadyRef,
    exportLayerMode,
    exportCanvasMounted,
    exportDraftSnapshot,
    exportCanvasSize,
    submitting,
    leaving,
    previewing,
    cutoutPanelVisible,
    cutoutPanelMode,
    leaveConfirmVisible,
    setLeaveConfirmVisible,
    missingForegroundConfirmVisible,
    setMissingForegroundConfirmVisible,
    workspaceMode,
    fineEditorConfirming,
    rulerMode,
    activeFineEditorTool,
    setActiveFineEditorTool,
    setEditorViewportHeight,
    textInputRequestVersion,
    isDualMode,
    scaleEditorSize,
    contentWidth,
    contentHeight,
    canvasDisplayScale,
    canvasRenderWidth,
    canvasRenderHeight,
    canvasFrameLeft,
    canvasFrameTop,
    opacitySliderTop,
    draft,
    isLoading,
    isCuttingOut,
    uiState,
    selectedElement,
    activeTransformOverride,
    activeScene,
    cutoutLibraryAssets,
    pendingCutoutAsset,
    orderedLayerElements,
    closeTool,
    selectElement,
    updateSceneOpacity,
    addCutoutToCanvas,
    updateSelectedTextContent,
    expandSelectedTextWidth,
    beginElementGesture,
    updateSelectedTransform,
    finishElementGesture,
    moveLayerToEdgeById,
    shouldShowFineEditorRingLayer,
    assetUriMap,
    pendingCutoutPreviewUri,
    editingTextElement,
    selectedImageElement,
    imageOutlineEditor,
    textEditor,
    selectedImageCutout,
    outlinePreview,
    textColorPreview,
    textStylePreview,
    hasEditorLayers,
    hasPreviewBackground,
    selectedTransform,
    handleOpenImageOutline,
    fineEditorTopBarActions,
    handleOpenPreview,
    handleConfirmFineEditor,
    handleDeleteEditorElement,
    handleDoubleTapFillImage,
    handleSelectImageSource,
    handleAfterCloseImagePanel,
    handleRequestLeave,
    handleConfirmLeave,
    handleSubmit,
    handleRequestSubmit,
    handlePressElement,
    handlePressSelectedText,
    handleTextKeyboardVisibilityChange,
    handleSelectFineEditorRulerMode,
    handleCutoutSelectedImage,
    handleConfirmSelectedImageCutout,
    handlePressTool,
    handleOpenCutoutGuide,
    handleCloseCutoutPanel,
    handleCancelPendingCutout,
    handleConfirmPendingCutout,
    handleBlockedPendingCutoutClose,
    handleAcknowledgeCutoutGuide,
    handleAfterCloseCutoutPanel,
    handleDeleteCutoutAsset,
    overviewActions,
  } = useDiyWorkspaceLogic({ mode });

  if (isLoading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: "#F2F2F2",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ color: "#222222", fontSize: scaleSize(14) }}>
          正在加载 DIY 编辑器...
        </Text>
      </View>
    );
  }

  if (!draft || !activeScene) {
    return (
      <View style={{ flex: 1, backgroundColor: "#F2F2F2" }}>
        <View
          style={{
            paddingTop: insets.top,
            height: insets.top + scaleSize(52),
            justifyContent: "center",
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="返回"
            hitSlop={12}
            onPress={() => {
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace("/home");
              }
            }}
            style={{
              marginLeft: scaleSize(14),
              width: scaleSize(36),
              height: scaleSize(36),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <DiyBackIcon size={scaleSize(22)} color="#222222" />
          </Pressable>
        </View>
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: scaleSize(32),
          }}
        >
          <Text
            style={{
              color: "#222222",
              fontSize: scaleSize(15),
              textAlign: "center",
            }}
          >
            当前设计加载失败，请返回首页重新进入
          </Text>
        </View>
      </View>
    );
  }

  const renderExportCanvas = () => {
    if (!exportCanvasMounted || !exportDraftSnapshot) {
      return null;
    }

    // 高分辨率工厂图导出:画布 = 线稿区(出血禁用时)或线稿区 + 四周出血。
    // 元素坐标系与线稿区对齐(编辑画布"线稿铺满"的所见即所得),出血偏移作为
    // 元素渲染原点;铺满画布的 cover 背景图向外扩出血逻辑量覆盖出血带。
    // 出血禁用时 exportBleedPx=0,全部几何退化为"导出图=所见即所得"。
    const exportBleedPx =
      exportCanvasSize && FACTORY_EXPORT_BLEED_ENABLED
        ? FACTORY_BLEED_EXPORT_PX
        : 0;
    const exportContentWidth = exportCanvasSize
      ? exportCanvasSize.width - exportBleedPx * 2
      : undefined;
    const exportContentHeight = exportCanvasSize
      ? exportCanvasSize.height - exportBleedPx * 2
      : undefined;
    // displayScale 与内容区对齐，保证 scaleCanvasValue 系计算与元素渲染同一坐标系。
    const exportDisplayScale = exportContentWidth
      ? exportContentWidth / scaleSize(DIY_CANVAS_WIDTH)
      : canvasDisplayScale;
    // 出血换算回逻辑坐标,用于满幅背景元素外扩(transform 是逻辑单位)。
    const bleedLogicX = exportContentWidth
      ? (exportBleedPx * DIY_CANVAS_WIDTH) / exportContentWidth
      : 0;
    const bleedLogicY = exportContentHeight
      ? (exportBleedPx * DIY_CANVAS_HEIGHT) / exportContentHeight
      : 0;
    const expandExportScene = (
      scene: DiyDraft["scenes"][keyof DiyDraft["scenes"]],
    ) => {
      if (bleedLogicX <= 0 || bleedLogicY <= 0) {
        return scene;
      }

      return {
        ...scene,
        elements: scene.elements.map((element) => {
          if (!isFullBleedCoverImageElement(element)) {
            return element;
          }

          const transform = element.transform;

          return {
            ...element,
            transform: {
              ...transform,
              x: transform.x - bleedLogicX,
              y: transform.y - bleedLogicY,
              width: transform.width + bleedLogicX * 2,
              height: transform.height + bleedLogicY * 2,
            },
          };
        }),
      };
    };

    return (
      <View
        collapsable={false}
        pointerEvents="none"
        style={{
          position: "absolute",
          left: -canvasRenderHeight - scaleSize(240),
          top: insets.top + scaleEditorSize(DIY_CANVAS_FRAME_TOP),
        }}
      >
        <View
          ref={exportTextureAtlasRef}
          collapsable={false}
          renderToHardwareTextureAndroid
          needsOffscreenAlphaCompositing
          style={{
            width: canvasRenderHeight,
            height: canvasRenderHeight,
            backgroundColor: "rgba(0,0,0,0)",
            overflow: "hidden",
            alignItems: "flex-start",
            justifyContent: "flex-start",
          }}
        >
          <DiyEditorCanvas
            key={`${exportDraftSnapshot.updatedAt}:${exportLayerMode}`}
            ref={exportCanvasRef}
            backgroundScene={expandExportScene(
              exportDraftSnapshot.scenes.background,
            )}
            foregroundScene={expandExportScene(
              exportDraftSnapshot.scenes.foreground,
            )}
            selectedElement={undefined}
            assetUriMap={assetUriMap}
            onPressElement={() => {}}
            onPressEmpty={() => {}}
            onBeginGesture={() => {}}
            onUpdateTransform={() => {}}
            onFinishGesture={() => {}}
            viewportScale={1}
            displayScale={exportDisplayScale}
            renderWidth={exportCanvasSize?.width}
            renderHeight={exportCanvasSize?.height}
            renderContentWidth={exportContentWidth}
            renderContentHeight={exportContentHeight}
            renderContentOffsetX={exportBleedPx}
            renderContentOffsetY={exportBleedPx}
            interactiveSceneKey={undefined}
            showBackgroundLayer={
              exportLayerMode === "background" ||
              (exportLayerMode === "composite" && isDualMode)
            }
            showForegroundLayer={
              exportLayerMode === "foreground" ||
              // 组合导出必须包含双层设计，不能跟随当前正在编辑的场景隐藏另一层。
              exportLayerMode === "composite"
            }
            backgroundLayerOpacity={1}
            showCaseOverlay={exportLayerMode === "composite"}
            caseBaseImageUri={exportDraftSnapshot.product.caseBaseImageUri}
            caseBackImageUri={exportDraftSnapshot.product.caseBackImageUri}
            // 导出图由真机图 + 镜头编辑图 + 用户背景/前景图组成；线稿只用于精调页。
            caseMaskImageUri={exportDraftSnapshot.product.caseMaskImageUri}
            transparentBackground={exportLayerMode !== "composite"}
            ignoreElementOpacity
            onRenderReadyChange={(ready) => {
              exportCanvasReadyRef.current = ready;
            }}
          />
        </View>
      </View>
    );
  };

  if (workspaceMode === "overview") {
    return (
      <>
        <StatusBar style="dark" translucent backgroundColor="transparent" />
        <DiyEditorOverview
          draft={draft}
          mode={mode}
          assetUriMap={assetUriMap}
          submitting={submitting}
          previewing={previewing}
          onBack={handleRequestLeave}
          onSelectScene={overviewActions.onSelectScene}
          onEdit={overviewActions.onEdit}
          onUpload={overviewActions.onUpload}
          onPreview={handleOpenPreview}
          onSwitchColorVariant={overviewActions.onSwitchColorVariant}
          onNext={overviewActions.onNext}
          onSubmit={handleRequestSubmit}
        />
        {renderExportCanvas()}
        <DiyMissingForegroundDialog
          visible={missingForegroundConfirmVisible}
          submitting={submitting}
          onCancel={() => setMissingForegroundConfirmVisible(false)}
          onConfirm={() => void handleSubmit()}
        />
        <DiyLeaveConfirmSheet
          visible={leaveConfirmVisible}
          saving={leaving}
          onClose={() => {
            if (!leaving) setLeaveConfirmVisible(false);
          }}
          onContinueEdit={() => {
            if (!leaving) setLeaveConfirmVisible(false);
          }}
          onSaveAndLeave={handleConfirmLeave}
        />
      </>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#F2F2F2" }}>
      <StatusBar style="dark" translucent backgroundColor="transparent" />
      <FineEditorHeader
        insets={insets} scaleSize={scaleSize} draft={draft} isDualMode={isDualMode}
        fineEditorConfirming={fineEditorConfirming} previewing={previewing}
        hasPreviewBackground={hasPreviewBackground} handleConfirmFineEditor={handleConfirmFineEditor}
        handleOpenPreview={handleOpenPreview}
      />

      <FineEditorViewport contentWidth={contentWidth} setEditorViewportHeight={setEditorViewportHeight}>
        <View
          style={{
            height: contentHeight,
            width: "100%",
            position: "relative",
          }}
        >
          <Pressable
            onPress={() => selectElement(undefined)}
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              width: canvasFrameLeft,
              backgroundColor: "transparent",
            }}
          />
          <Pressable
            onPress={() => selectElement(undefined)}
            style={{
              position: "absolute",
              left: canvasFrameLeft + canvasRenderWidth,
              top: 0,
              right: 0,
              bottom: 0,
              backgroundColor: "transparent",
            }}
          />
          <Pressable
            onPress={() => selectElement(undefined)}
            style={{
              position: "absolute",
              left: canvasFrameLeft,
              top: 0,
              width: canvasRenderWidth,
              height: canvasFrameTop,
              backgroundColor: "transparent",
            }}
          />
          <Pressable
            onPress={() => selectElement(undefined)}
            style={{
              position: "absolute",
              left: canvasFrameLeft,
              top: canvasFrameTop + canvasRenderHeight,
              width: canvasRenderWidth,
              bottom: 0,
              backgroundColor: "transparent",
            }}
          />
          {/*
           * 透明度滑块固定挂载，仅在前景态可见。
           * 避免切换场景时 mount/unmount 触发兄弟节点 reflow，导致画布闪一下。
           */}
          {isDualMode ? (
            <View
              pointerEvents={
                draft.activeScene === "foreground" ? "auto" : "none"
              }
              style={{
                position: "absolute",
                left: scaleEditorSize(DIY_OPACITY_SLIDER_LEFT),
                top: opacitySliderTop,
                zIndex: 1,
                opacity: draft.activeScene === "foreground" ? 1 : 0,
              }}
            >
              <DiyEditorOpacitySlider
                label="背景图透明度"
                value={draft.scenes.foreground.backgroundOpacity}
                onChange={(value) => updateSceneOpacity("foreground", value)}
              />
            </View>
          ) : null}

          <View
            pointerEvents={fineEditorConfirming ? "none" : "box-none"}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 0,
              height: contentHeight,
              overflow: "visible",
              zIndex: 1,
            }}
          >
            <DiyEditorCanvas
              ref={canvasRef}
              backgroundScene={draft.scenes.background}
              foregroundScene={draft.scenes.foreground}
              selectedElement={selectedElement}
              activeTransformOverride={activeTransformOverride}
              outlinePreview={outlinePreview}
              textColorPreview={textColorPreview}
              textStylePreview={textStylePreview}
              assetUriMap={assetUriMap}
              onPressElement={handlePressElement}
              onPressEmpty={() => selectElement(undefined)}
              onBeginGesture={beginElementGesture}
              onUpdateTransform={updateSelectedTransform}
              onFinishGesture={finishElementGesture}
              onTextContentWidthChange={expandSelectedTextWidth}
              onDeleteSelected={() => {
                const currentSelectedElement = selectedElementRef.current;
                if (currentSelectedElement) {
                  handleDeleteEditorElement(currentSelectedElement.id);
                }
              }}
              onPressSelectedText={handlePressSelectedText}
              onDoubleTapFillImage={handleDoubleTapFillImage}
              onSelectTransformMode={handleSelectFineEditorRulerMode}
              viewportScale={1}
              displayScale={canvasDisplayScale}
              interactionWidth={contentWidth}
              interactionHeight={contentHeight}
              canvasOffsetX={canvasFrameLeft}
              canvasOffsetY={canvasFrameTop}
              interactiveSceneKey={draft.activeScene}
              showBackgroundLayer={isDualMode}
              showForegroundLayer={
                !isDualMode || draft.activeScene === "foreground"
              }
              backgroundLayerOpacity={
                isDualMode && draft.activeScene === "foreground"
                  ? draft.scenes.foreground.backgroundOpacity
                  : 1
              }
              showCaseOverlay
              caseBaseImageUri={draft.product.caseBaseImageUri}
              caseBackImageUri={draft.product.caseBackImageUri}
              caseLineImageUri={draft.product.caseLineImageUri}
              caseRingImageUri={draft.product.caseRingImageUri}
              showRingLayer={shouldShowFineEditorRingLayer}
              ringAboveForeground={!isDualMode}
              transparentBackground={false}
              showOverflowPreview
            />
          </View>

          <View
            style={{
              position: "absolute",
              left: scaleSize(38),
              right: scaleSize(38),
              bottom: 0,
              height: scaleEditorSize(45),
              overflow: "hidden",
              zIndex: 30,
              elevation: 30,
              display: activeFineEditorTool === "text" ? "none" : "flex",
            }}
          >
            <DiyEditorRuler
              mode={rulerMode}
              disabled={!selectedElement || fineEditorConfirming}
              value={
                rulerMode === "rotate"
                  ? (selectedTransform?.rotation ?? 0)
                  : selectedElement && selectedTransform
                    ? Math.max(
                        DIY_EDITOR_MIN_SCALE,
                        Math.min(
                          DIY_EDITOR_MAX_SCALE,
                          selectedTransform.width /
                            Math.max(
                              fineEditorScaleBaselines[selectedElement.id] ??
                                selectedTransform.width,
                              1,
                            ),
                        ),
                      )
                    : 1
              }
              onBegin={beginElementGesture}
              onChange={(value) => {
                if (!selectedElement || !selectedTransform) return;
                if (rulerMode === "rotate") {
                  updateSelectedTransform({ rotation: value });
                  return;
                }

                const current = selectedTransform;
                const baselineWidth = Math.max(
                  fineEditorScaleBaselines[selectedElement.id] ?? current.width,
                  1,
                );
                const nextWidth = baselineWidth * value;
                const ratio = nextWidth / Math.max(current.width, 1);
                const nextHeight = current.height * ratio;
                updateSelectedTransform({
                  width: nextWidth,
                  height: nextHeight,
                  x: current.x + (current.width - nextWidth) / 2,
                  y: current.y + (current.height - nextHeight) / 2,
                });
              }}
              onEnd={finishElementGesture}
            />
          </View>
        </View>
      </FineEditorViewport>

      {renderExportCanvas()}

      <View style={{ height: scaleSize(172), position: "relative" }}>
        <Pressable
          disabled={fineEditorConfirming}
          onPress={() => handlePressTool("image")}
          style={{
            position: "absolute",
            left: scaleSize(20),
            top: scaleSize(26),
            width: scaleSize(24),
            height: scaleSize(36),
          }}
        >
          <Image
            source={FINE_EDITOR_IMAGE_ICON}
            resizeMode="contain"
            style={{ width: "100%", height: "100%" }}
          />
        </Pressable>

        <View
          style={{
            position: "absolute",
            left: scaleSize(65),
            top: scaleSize(16),
            width: scaleSize(245),
            height: scaleSize(56),
            borderRadius: scaleSize(28),
            borderWidth: 0.5,
            borderColor: "rgba(34,34,34,0.1)",
            overflow: "hidden",
          }}
        >
          <ScrollView
            horizontal
            bounces={false}
            scrollEnabled={!fineEditorConfirming}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
              flexGrow: 1,
              height: "100%",
              paddingHorizontal: scaleSize(8),
              alignItems: "center",
              gap: scaleSize(4),
              justifyContent: "center",
            }}
          >
            {fineEditorTopBarActions.map((item) => (
              <Pressable
                key={item.key}
                disabled={!selectedElement || fineEditorConfirming}
                onPress={item.onPress}
                style={{
                  width: scaleSize(57),
                  height: scaleSize(42),
                  alignItems: "center",
                  justifyContent: "flex-start",
                  opacity: selectedElement ? 1 : 0.35,
                }}
              >
                {item.key === "front" ? (
                  <View
                    style={{
                      marginTop: scaleSize(4),
                      width: scaleSize(16),
                      height: scaleSize(16),
                    }}
                  >
                    <DiyBringToFrontIcon
                      size={scaleSize(16)}
                      color="rgba(28,28,30,0.7)"
                    />
                  </View>
                ) : item.key === "font" ? (
                  <View style={{ marginTop: scaleSize(4), width: scaleSize(16), height: scaleSize(16) }}>
                    <DiyTextIcon size={scaleSize(16)} color="rgba(28,28,30,0.7)" />
                  </View>
                ) : item.key === "color" ? (
                  <View style={{ marginTop: scaleSize(4), width: scaleSize(16), height: scaleSize(16) }}>
                    <DiyTextColorIcon size={scaleSize(16)} color="rgba(28,28,30,0.7)" />
                  </View>
                ) : (
                  <Image
                    source={item.icon!}
                    resizeMode="contain"
                    style={{
                      marginTop: scaleSize(4),
                      width: scaleSize(16),
                      height: scaleSize(16),
                    }}
                  />
                )}
                <Text
                  style={{
                    marginTop: scaleSize(4),
                    width: scaleSize(57),
                    color: "rgba(28,28,30,0.7)",
                    fontSize: scaleSize(12),
                    textAlign: "center",
                  }}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        <Pressable
          disabled={fineEditorConfirming}
          onPress={() => handlePressTool("layers")}
          style={{
            position: "absolute",
            left: scaleSize(331),
            top: scaleSize(26),
            width: scaleSize(24),
            height: scaleSize(36),
          }}
        >
          <Image
            source={FINE_EDITOR_LAYERS_ICON}
            resizeMode="contain"
            style={{ width: "100%", height: "100%" }}
          />
        </Pressable>

        <ScrollView
          horizontal
          bounces={false}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: scaleSize(17), paddingHorizontal: scaleSize(4) }}
          style={{
            position: "absolute",
            left: scaleSize(84),
            right: scaleSize(84),
            top: scaleSize(96),
            height: scaleSize(34),
          }}
        >
          {[
            { key: "scale", label: "缩放" },
            { key: "rotate", label: "旋转" },
            { key: "cutout", label: "抠图" },
            { key: "outline", label: "描边" },
            { key: "text", label: "文字" },
          ].map((item) => {
            const isRulerMode = item.key === "scale" || item.key === "rotate";
            const active = activeFineEditorTool === item.key;
            const enabled =
              (isRulerMode &&
                !fineEditorConfirming &&
                !isCuttingOut) ||
              (item.key === "cutout" &&
                selectedElement?.type === "image" &&
                !fineEditorConfirming &&
                !isCuttingOut) ||
              (item.key === "outline" &&
                Boolean(selectedImageElement) &&
                !fineEditorConfirming &&
                !isCuttingOut) ||
              (item.key === "text" && !fineEditorConfirming && !isCuttingOut);

            return (
              <Pressable
                key={item.key}
                disabled={!enabled}
                onPress={() => {
                  if (item.key === "scale" || item.key === "rotate") {
                    handleSelectFineEditorRulerMode(item.key);
                    return;
                  }

                  if (item.key === "cutout") {
                    setActiveFineEditorTool("cutout");
                    void handleCutoutSelectedImage();
                    return;
                  }

                  if (item.key === "outline") {
                    setActiveFineEditorTool("outline");
                    handleOpenImageOutline();
                    return;
                  }

                  if (item.key === "text") {
                    setActiveFineEditorTool("text");
                    handlePressTool("text");
                  }
                }}
                style={{
                  width: scaleSize(32),
                  height: scaleSize(30),
                  position: "relative",
                  alignItems: "center",
                  opacity: enabled ? 1 : 0.35,
                }}
              >
                <Text
                  style={{
                    width: scaleSize(32),
                    color: active ? "#1C1C1E" : "rgba(28,28,30,0.5)",
                    fontSize: scaleSize(14),
                    textAlign: "center",
                  }}
                >
                  {item.label}
                </Text>
                {active ? (
                  <View
                    style={{
                      position: "absolute",
                      left: 0,
                      bottom: 0,
                      width: scaleSize(32),
                      height: scaleSize(2),
                      backgroundColor: "#1C1C1E",
                    }}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>

        <Pressable
          disabled={!selectedElement || fineEditorConfirming}
          onPress={() => {
            const currentSelectedElement = selectedElementRef.current;
            if (currentSelectedElement) {
              handleDeleteEditorElement(currentSelectedElement.id);
            }
          }}
          style={{
            position: "absolute",
            left: scaleSize(20),
            top: scaleSize(88),
            width: scaleSize(50),
            height: scaleSize(50),
            borderRadius: scaleSize(25),
            backgroundColor: "#1C1C1E",
            alignItems: "center",
            justifyContent: "center",
            opacity: selectedElement && !fineEditorConfirming ? 1 : 0.32,
          }}
        >
          <DiyFineEditorDeleteIcon size={scaleSize(24)} />
        </Pressable>
        <Pressable
          disabled={!hasEditorLayers || fineEditorConfirming}
          onPress={() => void handleConfirmFineEditor()}
          style={{
            position: "absolute",
            right: scaleSize(20),
            top: scaleSize(88),
            width: scaleSize(50),
            height: scaleSize(50),
            borderRadius: scaleSize(25),
            backgroundColor: "#1C1C1E",
            alignItems: "center",
            justifyContent: "center",
            opacity: hasEditorLayers && !fineEditorConfirming ? 1 : 0.32,
          }}
        >
          {fineEditorConfirming ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <DiyFineEditorConfirmIcon size={scaleSize(25)} />
          )}
        </Pressable>
      </View>

      <ImageOutlineEditorSheet editor={imageOutlineEditor} />
      <TextFontEditorSheet editor={textEditor} />
      <TextColorEditorSheet editor={textEditor} />
      <TextKeyboardInput
        element={editingTextElement}
        requestVersion={textInputRequestVersion}
        disabled={fineEditorConfirming || isCuttingOut}
        onChangeText={updateSelectedTextContent}
        onKeyboardVisibilityChange={handleTextKeyboardVisibilityChange}
      />

      <DiyImagePanel
        visible={uiState.activeTool === "image"}
        onClose={closeTool}
        onAfterClose={handleAfterCloseImagePanel}
        onSelectFromCamera={() => handleSelectImageSource("camera")}
        onSelectFromAlbum={() => handleSelectImageSource("library")}
      />

      <DiyCutoutPanel
        visible={cutoutPanelVisible}
        mode={cutoutPanelMode}
        onClose={handleCloseCutoutPanel}
        onAfterClose={handleAfterCloseCutoutPanel}
        libraryAssets={cutoutLibraryAssets}
        assetUriMap={assetUriMap}
        onPressAdd={handleOpenCutoutGuide}
        onAcknowledgeGuide={handleAcknowledgeCutoutGuide}
        onDeleteCutout={handleDeleteCutoutAsset}
        onSelectCutout={(assetId) => {
          void addCutoutToCanvas(assetId);
        }}
      />

      <DiyWorkspaceLayersPanel
        visible={uiState.activeTool === "layers"}
        onClose={closeTool}
        layers={orderedLayerElements}
        selectedElementId={selectedElement?.id}
        assetUriMap={assetUriMap}
        onSelectLayer={(elementId) => selectElement(elementId)}
        onBringLayerToFront={(elementId) => {
          selectElement(elementId);
          moveLayerToEdgeById(elementId, "front");
        }}
        onSendLayerToBack={(elementId) => {
          selectElement(elementId);
          moveLayerToEdgeById(elementId, "back");
        }}
        onDeleteLayer={(elementId) => {
          selectElement(elementId);
          handleDeleteEditorElement(elementId);
        }}
      />

      <DiyCutoutResultSheet
        visible={Boolean(pendingCutoutAsset)}
        previewUri={pendingCutoutPreviewUri}
        onClose={handleBlockedPendingCutoutClose}
        onCancel={handleCancelPendingCutout}
        onConfirm={handleConfirmPendingCutout}
        closeOnOverlayPress={false}
      />

      <DiySelectedImageCutoutDialog
        state={selectedImageCutout.state}
        onDone={selectedImageCutout.dismiss}
        onConfirm={() => void handleConfirmSelectedImageCutout()}
      />

      <DiyMissingForegroundDialog
        visible={missingForegroundConfirmVisible}
        submitting={submitting}
        onCancel={() => setMissingForegroundConfirmVisible(false)}
        onConfirm={() => void handleSubmit()}
      />

      <DiyLeaveConfirmSheet
        visible={leaveConfirmVisible}
        saving={leaving}
        onClose={() => {
          if (!leaving) {
            setLeaveConfirmVisible(false);
          }
        }}
        onContinueEdit={() => {
          if (!leaving) {
            setLeaveConfirmVisible(false);
          }
        }}
        onSaveAndLeave={handleConfirmLeave}
      />
    </View>
  );
}
