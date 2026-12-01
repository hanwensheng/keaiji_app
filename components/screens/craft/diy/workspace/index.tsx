import { WorkspacePreviewLock } from './components/workspace-preview-lock';
import { FineEditorToolbar } from './components/fine-editor-toolbar';
import { WorkspaceExportCanvas } from './components/workspace-export-canvas';
import { Pressable, Text, View } from "react-native";
import { useCallback, useRef, useSyncExternalStore } from 'react';
import { useFocusEffect, type Href } from 'expo-router';
import { consumeCutoutPurchaseReturn, getCutoutCount, subscribeCutoutCount, syncCutoutCount } from '@/features/diy/cutout-session';

import { DiyEditorCanvas } from "@/components/diy-canvas/canvas";
import { DiyEditorOverview } from "./components/workspace-overview";
import { DiyEditorRuler } from "@/components/diy-editor/diy-editor-ruler";
import { DiyBackIcon } from "@/components/diy-editor/diy-editor-icons";
import { DiyEditorOpacitySlider } from "@/components/diy-canvas/opacity-slider";
import { ConfirmDialogModal } from "@/components/ui/confirm-dialog-modal";
import { DiyImagePanel } from "@/components/diy-editor/panels/diy-editor-panels";
import { ImageOutlineEditorSheet } from "./outline/image-outline-editor-sheet";
import { TextColorEditorSheet } from "./text/text-color-editor-sheet";
import { TextFontEditorSheet } from "./text/text-font-editor-sheet";
import { TextKeyboardInput } from "./text/text-keyboard-input";

import { FineEditorHeader } from './components/fine-editor-header';
import { FineEditorViewport } from './components/fine-editor-viewport';
import { DiyWorkspaceLayersPanel } from './components/layers-panel';
import { DiyLeaveConfirmSheet } from './components/workspace-dialogs';
import { DiySelectedImageCutoutDialog } from './cutout/selected-image-cutout-dialog';
import { CutoutPreviewSheet } from './cutout/cutout-preview-sheet';
import { useDiyWorkspaceLogic, DIY_OPACITY_SLIDER_LEFT } from './index.logic';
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
    rulerValue,
    handleRulerChange,
    handleDeleteSelected,
    handleMoveLayerUp,
    handleMoveLayerDown,
    handleDeleteLayer,
    exportLayerMode,
    exportCanvasMounted,
    exportDraftSnapshot,
    exportRenderId,
    exportPreviewScene,
    onExportRenderReadyChange,
    exportAssetUriMap,
    exportCraftMode,
    exportCanvasSize,
    submitting,
    fontsReady,
    submitLoading,
    submitLoadingLabel,
    leaving,
    previewing,
    leaveConfirmVisible,
    setLeaveConfirmVisible,
    missingScene,
    setMissingScene,
    workspaceMode,
    effectiveMode,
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
    orderedLayerElements,
    closeTool,
    selectElement,
    updateSceneOpacity,
    updateSelectedTextContent,
    expandSelectedTextWidth,
    beginElementGesture,
    updateSelectedTransform,
    finishElementGesture,
    shouldShowFineEditorRingLayer,
    canvasAssetUriMap,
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
    handleOpenImageOutline,
    fineEditorTopBarActions,
    handleOpenPreview,
    handleConfirmFineEditor,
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
    overviewActions,
  } = useDiyWorkspaceLogic({ mode });
  const remainingCutoutCount = useSyncExternalStore(subscribeCutoutCount, getCutoutCount, getCutoutCount);
  const openCutoutPurchase = useRef(false);
  const awaitingCutoutPurchaseReturnRef = useRef(false);
  const pendingCutoutUri = useRef<string | undefined>(undefined);
  const startSelectedImageCutoutRef = useRef(selectedImageCutout.start);
  startSelectedImageCutoutRef.current = selectedImageCutout.start;
  useFocusEffect(useCallback(() => {
    const purchased = consumeCutoutPurchaseReturn();
    const returnedFromPurchase = awaitingCutoutPurchaseReturnRef.current;
    awaitingCutoutPurchaseReturnRef.current = false;
    if (purchased || returnedFromPurchase) {
      void syncCutoutCount({ force: true });
    }
    if (purchased) {
      startSelectedImageCutoutRef.current();
    }
  }, []));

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
        <WorkspacePreviewLock visible label={submitLoading ? '正在准备设计' : '正在恢复设计'} />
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

  if (workspaceMode === "overview") {
    return (
      <>
        <WorkspacePreviewLock visible={previewing || submitLoading} label={submitLoading ? submitLoadingLabel : undefined} />
        <DiyEditorOverview
          draft={draft}
          mode={effectiveMode}
          fontsReady={fontsReady}
          assetUriMap={canvasAssetUriMap}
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
        <WorkspaceExportCanvas
          exportPreviewScene={exportPreviewScene}
          exportRenderId={exportRenderId}
          onExportRenderReadyChange={onExportRenderReadyChange}
          exportCanvasMounted={exportCanvasMounted}
          exportDraftSnapshot={exportDraftSnapshot}
          exportCanvasSize={exportCanvasSize}
          scaleSize={scaleSize}
          canvasDisplayScale={canvasDisplayScale}
          canvasRenderHeight={canvasRenderHeight}
          insets={insets}
          scaleEditorSize={scaleEditorSize}
          exportTextureAtlasRef={exportTextureAtlasRef}
          exportLayerMode={exportLayerMode}
          exportCanvasRef={exportCanvasRef}
          exportAssetUriMap={exportAssetUriMap}
          exportCraftMode={exportCraftMode}
        />
        <ConfirmDialogModal
          visible={missingScene !== null}
          title={(missingScene === 'background' ? '背景图' : '前景图') + '缺失'}
          message={'您还没有上传' + (missingScene === 'background' ? '背景图' : '前景图') + '，确定以纯透明制作吗？'}
          cancelLabel="取消"
          confirmLabel="确认"
          loading={submitting}
          onCancel={() => setMissingScene(null)}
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
      <WorkspacePreviewLock visible={previewing || submitLoading} label={submitLoading ? submitLoadingLabel : undefined} />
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
                // 滑块必须高于后绘制的全视口画布，避免 iOS 命中被遮挡。
                zIndex: 2,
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
              assetUriMap={canvasAssetUriMap}
              onPressElement={handlePressElement}
              onPressEmpty={() => selectElement(undefined)}
              onBeginGesture={beginElementGesture}
              onUpdateTransform={updateSelectedTransform}
              onFinishGesture={finishElementGesture}
              onTextContentWidthChange={expandSelectedTextWidth}
              onDeleteSelected={handleDeleteSelected}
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
              display:
                activeFineEditorTool === "text" || activeFineEditorTool === "outline"
                  ? "none"
                  : "flex",
            }}
          >
            <DiyEditorRuler
              mode={rulerMode}
              disabled={!selectedElement || fineEditorConfirming}
              value={rulerValue}
              onBegin={beginElementGesture}
              onChange={handleRulerChange}
              onEnd={finishElementGesture}
            />
          </View>
        </View>
      </FineEditorViewport>

      <WorkspaceExportCanvas
        exportPreviewScene={exportPreviewScene}
        exportRenderId={exportRenderId}
        onExportRenderReadyChange={onExportRenderReadyChange}
        exportCanvasMounted={exportCanvasMounted}
        exportDraftSnapshot={exportDraftSnapshot}
        exportCanvasSize={exportCanvasSize}
        scaleSize={scaleSize}
        canvasDisplayScale={canvasDisplayScale}
        canvasRenderHeight={canvasRenderHeight}
        insets={insets}
        scaleEditorSize={scaleEditorSize}
        exportTextureAtlasRef={exportTextureAtlasRef}
        exportLayerMode={exportLayerMode}
        exportCanvasRef={exportCanvasRef}
        exportAssetUriMap={exportAssetUriMap}
        exportCraftMode={exportCraftMode}
      />

      <FineEditorToolbar
        scaleSize={scaleSize}
        fineEditorConfirming={fineEditorConfirming}
        handlePressTool={handlePressTool}
        fineEditorTopBarActions={fineEditorTopBarActions}
        selectedElement={selectedElement}
        activeFineEditorTool={activeFineEditorTool}
        isCuttingOut={isCuttingOut}
        selectedImageElement={selectedImageElement}
        handleSelectFineEditorRulerMode={handleSelectFineEditorRulerMode}
        setActiveFineEditorTool={setActiveFineEditorTool}
        handleCutoutSelectedImage={() => {
          void syncCutoutCount({ force: true });
          handleCutoutSelectedImage();
        }}
        handleOpenImageOutline={handleOpenImageOutline}
        handleDeleteSelected={handleDeleteSelected}
        hasEditorLayers={hasEditorLayers}
        handleConfirmFineEditor={handleConfirmFineEditor}
      />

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

      <DiyWorkspaceLayersPanel
        visible={uiState.activeTool === "layers"}
        onClose={closeTool}
        layers={orderedLayerElements}
        selectedElementId={selectedElement?.id}
        assetUriMap={canvasAssetUriMap}
        onSelectLayer={selectElement}
        onMoveLayerUp={handleMoveLayerUp}
        onMoveLayerDown={handleMoveLayerDown}
        onDeleteLayer={handleDeleteLayer}
      />

      <DiySelectedImageCutoutDialog
        state={selectedImageCutout.state?.status === 'ready' ? null : selectedImageCutout.state}
        remainingCount={remainingCutoutCount}
        onDone={selectedImageCutout.dismiss}
        onConfirm={() => void handleConfirmSelectedImageCutout()}
      />
      <CutoutPreviewSheet
        sourceUri={selectedImageCutout.state?.status === 'ready' ? selectedImageCutout.state.sourceUri : undefined}
        remainingCount={remainingCutoutCount}
        onClose={selectedImageCutout.dismiss}
        onRecharge={() => { openCutoutPurchase.current = true; selectedImageCutout.dismiss(); }}
        onAfterClose={() => {
          if (openCutoutPurchase.current) {
            openCutoutPurchase.current = false;
            awaitingCutoutPurchaseReturnRef.current = true;
            router.push('/cutout-purchase' as Href);
          } else if (pendingCutoutUri.current) {
            const uri = pendingCutoutUri.current;
            pendingCutoutUri.current = undefined;
            void selectedImageCutout.run(uri);
          }
        }}
        onStart={() => { pendingCutoutUri.current = selectedImageCutout.state?.sourceUri; selectedImageCutout.dismiss(); }}
      />

      <ConfirmDialogModal
        visible={missingScene !== null}
        title={(missingScene === 'background' ? '背景图' : '前景图') + '缺失'}
        message={'您还没有上传' + (missingScene === 'background' ? '背景图' : '前景图') + '，确定以纯透明制作吗？'}
        cancelLabel="取消"
        confirmLabel="确认"
        loading={submitting}
        onCancel={() => setMissingScene(null)}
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
