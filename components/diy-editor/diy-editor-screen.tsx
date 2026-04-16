import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { captureRef } from 'react-native-view-shot';

import { getCraftPreviewSource } from '@/components/select/select-options';
import { useDiyEditor } from '@/features/diy-editor/use-diy-editor';
import type { DiyElement, DiyToolKey } from '@/features/diy-editor/types';
import { useDesignScale } from '@/hooks/use-design-scale';

import { DiyEditorCanvas } from './diy-editor-canvas';
import { DiyEditorFooter } from './diy-editor-footer';
import { DiyEditorHeader } from './diy-editor-header';
import {
  DiyRedoIcon,
  DiySaveIcon,
  DiyUndoIcon,
} from './diy-editor-icons';
import { DiyEditorOpacitySlider } from './diy-editor-opacity-slider';
import { DiyEditorPreviewModal } from './diy-editor-preview-modal';
import { DiyEditorToolbar } from './diy-editor-toolbar';
import {
  DiyCutoutPanel,
  DiyImagePanel,
  DiyLayersPanel,
  DiyStickerPanel,
  DiyTextPanel,
} from './panels/diy-editor-panels';

/**
 * 将路由参数收敛成单值字符串。
 */
function getSingleParam(value?: string | string[]) {
  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}

/**
 * DIY 编辑器页面主体。
 * 负责承接手机工艺页第三步“选择图案”的正式编辑流程。
 */
export function DiyEditorScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const params = useLocalSearchParams<{
    draftId?: string | string[];
    model?: string | string[];
    brand?: string | string[];
  }>();
  const canvasRef = useRef<View>(null);
  const [previewUri, setPreviewUri] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  const modelName = getSingleParam(params.model)?.trim() || undefined;
  const brandName = getSingleParam(params.brand)?.trim() || undefined;
  const routeDraftId = getSingleParam(params.draftId) || undefined;

  const {
    draft,
    isLoading,
    isSaving,
    errorMessage,
    setErrorMessage,
    uiState,
    setUiState,
    textDraft,
    setTextDraft,
    selectedElement,
    activeScene,
    orderedLayerElements,
    stickerPresets,
    canUndo,
    canRedo,
    selectScene,
    openTool,
    closeTool,
    selectElement,
    updateSceneOpacity,
    addImageFromPicker,
    createCutoutFromSelection,
    addTextElement,
    updateSelectedTextContent,
    addStickerElement,
    beginElementGesture,
    updateSelectedTransform,
    finishElementGesture,
    deleteSelectedElement,
    moveSelectedLayer,
    toggleSelectedVisible,
    toggleSelectedLocked,
    undo,
    redo,
    saveNow,
    submitDraft,
    updateRenderedPreviewUri,
  } = useDiyEditor({
    draftId: routeDraftId,
    modelName,
    brandName,
  });

  const assetUriMap = useMemo(() => {
    return Object.fromEntries((draft?.assets ?? []).map((item) => [item.id, item.uri]));
  }, [draft?.assets]);
  const casePreviewSource = useMemo(() => {
    if (!draft) {
      return undefined;
    }

    return getCraftPreviewSource({
      effectKey: draft.product.effectKey,
      materialKey: draft.product.materialKey,
    });
  }, [draft]);

  /**
   * 错误统一用原生弹窗提示，避免静默失败。
   */
  useEffect(() => {
    if (!errorMessage) {
      return;
    }

    Alert.alert('提示', errorMessage, [
      {
        text: '知道了',
        onPress: () => setErrorMessage(null),
      },
    ]);
  }, [errorMessage, setErrorMessage]);

  /**
   * 当选中文字并打开文字面板时，自动回填文案。
   */
  useEffect(() => {
    if (uiState.activeTool === 'text' && selectedElement?.type === 'text') {
      setTextDraft(selectedElement.text);
    }
  }, [selectedElement, setTextDraft, uiState.activeTool]);

  /**
   * 捕获当前画布生成预览图。
   */
  const captureCurrentPreview = useCallback(async () => {
    if (!canvasRef.current) {
      return undefined;
    }

    const previousSelectedElementId = uiState.selectedElementId;
    setUiState((current) => ({ ...current, selectedElementId: undefined }));
    await new Promise((resolve) => setTimeout(resolve, 60));

    const uri = await captureRef(canvasRef, {
      format: 'png',
      quality: 1,
      result: 'tmpfile',
    });
    setUiState((current) => ({ ...current, selectedElementId: previousSelectedElementId }));
    setPreviewUri(uri);
    await updateRenderedPreviewUri(uri);

    return uri;
  }, [setUiState, uiState.selectedElementId, updateRenderedPreviewUri]);

  /**
   * 打开预览。
   */
  const handleOpenPreview = useCallback(async () => {
    const uri = await captureCurrentPreview();

    if (uri) {
      setUiState((current) => ({ ...current, previewVisible: true }));
    }
  }, [captureCurrentPreview, setUiState]);

  /**
   * 立即保存。
   */
  const handleSave = useCallback(async () => {
    await captureCurrentPreview();
    await saveNow();
    Alert.alert('已保存', '当前 DIY 草稿已保存到本地，可随时回来继续编辑。');
  }, [captureCurrentPreview, saveNow]);

  /**
   * 提交设计并回到手机工艺页。
   */
  const handleSubmit = useCallback(async () => {
    try {
      setSubmitting(true);
      await captureCurrentPreview();
      await submitDraft();
      router.replace('/select-craft');
    } catch {
      Alert.alert('生成失败', '当前成图生成失败，请稍后重试。');
    } finally {
      setSubmitting(false);
    }
  }, [captureCurrentPreview, router, submitDraft]);

  /**
   * 点击画布元素时自动切换到对应场景。
   */
  const handlePressElement = useCallback(
    (element: DiyElement) => {
      if (draft?.activeScene !== element.scene) {
        selectScene(element.scene);
      }

      selectElement(element.id);
    },
    [draft?.activeScene, selectElement, selectScene]
  );

  /**
   * 切换工具面板，点击同一个工具时收起。
   */
  const handlePressTool = useCallback(
    (tool: DiyToolKey) => {
      if (uiState.activeTool === tool) {
        closeTool();
        return;
      }

      openTool(tool);
    },
    [closeTool, openTool, uiState.activeTool]
  );

  /**
   * 文字面板提交。
   */
  const handleSubmitText = useCallback(() => {
    const nextText = textDraft.trim();

    if (!nextText) {
      Alert.alert('请输入文字', '文字内容不能为空。');
      return;
    }

    if (selectedElement?.type === 'text') {
      updateSelectedTextContent(nextText);
      closeTool();
      return;
    }

    addTextElement(nextText);
  }, [addTextElement, closeTool, selectedElement?.type, textDraft, updateSelectedTextContent]);

  if (isLoading || !draft || !activeScene) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F7F7F7', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#222222', fontSize: scaleSize(14) }}>正在加载 DIY 编辑器...</Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#F7F7F7' }}>
      <DiyEditorHeader
        activeScene={draft.activeScene}
        onBack={() => router.back()}
        onSelectScene={(scene) => {
          selectScene(scene);
          closeTool();
        }}
      />

      <View
        style={{
          flex: 1,
          width: scaleSize(375),
          alignSelf: 'center',
          position: 'relative',
        }}>
        <View
          style={{
            height: scaleSize(572),
            width: '100%',
            position: 'relative',
          }}>
          <View
            style={{
              position: 'absolute',
              left: scaleSize(20),
              top: scaleSize(120),
            }}>
            <DiyEditorOpacitySlider
              label={draft.activeScene === 'background' ? '背景图透明度' : '前景图透明度'}
              value={activeScene.backgroundOpacity}
              onChange={(value) => updateSceneOpacity(draft.activeScene, value)}
            />
          </View>

          <View
            style={{
              position: 'absolute',
              left: scaleSize(78),
              top: scaleSize(32),
            }}>
            <DiyEditorCanvas
              ref={canvasRef}
              casePreviewSource={casePreviewSource}
              backgroundScene={draft.scenes.background}
              foregroundScene={draft.scenes.foreground}
              selectedElement={selectedElement}
              assetUriMap={assetUriMap}
              onPressElement={handlePressElement}
              onPressEmpty={() => selectElement(undefined)}
              onBeginGesture={beginElementGesture}
              onUpdateTransform={updateSelectedTransform}
              onFinishGesture={finishElementGesture}
            />
          </View>

          <View
            style={{
              position: 'absolute',
              left: scaleSize(197),
              top: scaleSize(528),
              flexDirection: 'row',
              gap: scaleSize(12),
            }}>
            <Pressable
              disabled={!canUndo}
              onPress={undo}
              style={{
                width: scaleSize(32),
                height: scaleSize(32),
                borderRadius: scaleSize(16),
                backgroundColor: '#FFFFFF',
                alignItems: 'center',
                justifyContent: 'center',
                shadowColor: '#15171E',
                shadowOpacity: 0.08,
                shadowRadius: scaleSize(12),
                shadowOffset: { width: 0, height: scaleSize(6) },
                elevation: 3,
              }}>
              <DiyUndoIcon size={scaleSize(18)} color={canUndo ? '#222222' : '#BFBFBF'} />
            </Pressable>

            <Pressable
              disabled={!canRedo}
              onPress={redo}
              style={{
                width: scaleSize(32),
                height: scaleSize(32),
                borderRadius: scaleSize(16),
                backgroundColor: '#FFFFFF',
                alignItems: 'center',
                justifyContent: 'center',
                shadowColor: '#15171E',
                shadowOpacity: 0.08,
                shadowRadius: scaleSize(12),
                shadowOffset: { width: 0, height: scaleSize(6) },
                elevation: 3,
              }}>
              <DiyRedoIcon size={scaleSize(18)} color={canRedo ? '#222222' : '#BFBFBF'} />
            </Pressable>
          </View>

          <Pressable
            onPress={handleSave}
            style={{
              position: 'absolute',
              left: scaleSize(285),
              top: scaleSize(528),
              width: scaleSize(70),
              height: scaleSize(32),
              borderRadius: scaleSize(16),
              backgroundColor: '#FFFFFF',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: scaleSize(4),
              shadowColor: '#15171E',
              shadowOpacity: 0.08,
              shadowRadius: scaleSize(12),
              shadowOffset: { width: 0, height: scaleSize(6) },
              elevation: 3,
            }}>
            <DiySaveIcon size={scaleSize(16)} />
            <Text
              style={{
                color: '#222222',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(14),
                fontWeight: '400',
              }}>
              {isSaving ? '保存中' : '保存'}
            </Text>
          </Pressable>
        </View>
      </View>

      <DiyEditorToolbar activeTool={uiState.activeTool} onPressTool={handlePressTool} />
      <DiyEditorFooter onPreview={handleOpenPreview} onSubmit={handleSubmit} submitting={submitting} />

      <DiyImagePanel
        visible={uiState.activeTool === 'image'}
        onClose={closeTool}
        onSelectFromAlbum={addImageFromPicker}
      />

      <DiyCutoutPanel
        visible={uiState.activeTool === 'cutout'}
        onClose={closeTool}
        canCreateCutout={selectedElement?.type === 'image' || selectedElement?.type === 'cutout'}
        onCreateCutout={createCutoutFromSelection}
      />

      <DiyTextPanel
        visible={uiState.activeTool === 'text'}
        onClose={closeTool}
        value={textDraft}
        onChangeText={setTextDraft}
        onSubmit={handleSubmitText}
        editingExisting={selectedElement?.type === 'text'}
      />

      <DiyStickerPanel
        visible={uiState.activeTool === 'sticker'}
        onClose={closeTool}
        presets={stickerPresets}
        onSelectSticker={addStickerElement}
      />

      <DiyLayersPanel
        visible={uiState.activeTool === 'layers'}
        onClose={closeTool}
        layers={orderedLayerElements}
        selectedElementId={selectedElement?.id}
        onSelectLayer={(elementId) => selectElement(elementId)}
        onMoveLayerUp={() => moveSelectedLayer('up')}
        onMoveLayerDown={() => moveSelectedLayer('down')}
        onDelete={deleteSelectedElement}
        onToggleVisible={toggleSelectedVisible}
        onToggleLocked={toggleSelectedLocked}
      />

      <DiyEditorPreviewModal
        visible={uiState.previewVisible}
        imageUri={previewUri ?? draft.summary.renderedPreviewUri}
        onClose={() => setUiState((current) => ({ ...current, previewVisible: false }))}
      />
    </View>
  );
}
