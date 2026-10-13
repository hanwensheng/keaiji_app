import { useCallback } from 'react';
import type { RefObject } from 'react';

import type { DiyElement } from '@/features/diy/document/types';
import type { useDiyEditor } from '@/features/diy/editor/use-diy-editor';

type LayerEditorOptions = Pick<ReturnType<typeof useDiyEditor>,
  'draft' | 'getCurrentDraft' | 'selectElement' | 'closeTool' | 'deleteElementById' |
  'duplicateSelectedElement' | 'moveSelectedLayerToEdge' | 'moveLayerToEdgeById'
> & {
  finishElementGesture: () => void;
  isDualMode: boolean;
  workspaceMode: 'overview' | 'fine-editor';
  setWorkspaceMode: (mode: 'overview' | 'fine-editor') => void;
  selectedElementRef: RefObject<DiyElement | undefined>;
};

/**
 * S4 图层操作统一入口：画布、图层面板、工具条共用领域回调。
 * 此处不复制草稿或图层预算；双场景合计 20 层门禁、排序与成图失效由新领域负责。
 */
export function useLayerEditor({
  draft, getCurrentDraft, selectElement, closeTool, deleteElementById,
  duplicateSelectedElement, moveSelectedLayerToEdge, moveLayerToEdgeById, finishElementGesture,
  isDualMode, workspaceMode, setWorkspaceMode, selectedElementRef,
}: LayerEditorOptions) {
  /** 点击画布只能选择活动场景，不自动切换场景。 */
  const handlePressElement = useCallback((element: DiyElement) => {
    if (!isDualMode && element.scene !== 'foreground') return;
    if (isDualMode && draft?.activeScene !== element.scene) return;
    // 切换图层前先提交当前临时变换，避免清理选中态时位置回退到草稿旧值。
    finishElementGesture();
    selectElement(element.id);
  }, [draft?.activeScene, finishElementGesture, isDualMode, selectElement]);

  /** 先完成删除事务；最后一层删除后关闭面板/清选中，下一帧才卸载精调页。 */
  const handleDeleteEditorElement = useCallback((elementId: string) => {
    const currentDraft = getCurrentDraft();
    const totalElementCount = currentDraft
      ? currentDraft.scenes.background.elements.length + currentDraft.scenes.foreground.elements.length
      : 0;
    const shouldReturnToOverview = workspaceMode === 'fine-editor' && totalElementCount <= 1;
    deleteElementById(elementId);
    if (!shouldReturnToOverview) return;
    closeTool();
    selectElement(undefined);
    requestAnimationFrame(() => setWorkspaceMode('overview'));
  }, [closeTool, deleteElementById, getCurrentDraft, selectElement, setWorkspaceMode, workspaceMode]);

  // 子按钮阻止冒泡后，必须显式先选中再操作，保持旧面板回调写回顺序。
  const handleBringLayerToFront = useCallback((elementId: string) => {
    finishElementGesture();
    selectElement(elementId);
    moveLayerToEdgeById(elementId, 'front');
  }, [finishElementGesture, moveLayerToEdgeById, selectElement]);
  const handleSendLayerToBack = useCallback((elementId: string) => {
    finishElementGesture();
    selectElement(elementId);
    moveLayerToEdgeById(elementId, 'back');
  }, [finishElementGesture, moveLayerToEdgeById, selectElement]);
  const handleDeleteLayer = useCallback((elementId: string) => {
    finishElementGesture();
    selectElement(elementId);
    handleDeleteEditorElement(elementId);
  }, [finishElementGesture, handleDeleteEditorElement, selectElement]);

  /** 画布与工具条删除读取同步 ref，避免使用上次 render 的选中对象。 */
  const handleDeleteSelected = useCallback(() => {
    const currentSelectedElement = selectedElementRef.current;
    if (currentSelectedElement) handleDeleteEditorElement(currentSelectedElement.id);
  }, [handleDeleteEditorElement, selectedElementRef]);

  return {
    handlePressElement, handleDeleteEditorElement, handleDeleteSelected,
    handleBringLayerToFront, handleSendLayerToBack, handleDeleteLayer,
    selectElement, duplicateSelectedElement, moveSelectedLayerToEdge,
  };
}
