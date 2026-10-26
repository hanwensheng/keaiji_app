import { useCallback, useEffect, useState } from 'react';

import { DIY_EDITOR_MAX_SCALE, DIY_EDITOR_MIN_SCALE, type DiyEditorRulerMode } from '@/components/diy-editor/diy-editor-ruler';
import type { useDiyEditor } from '@/features/diy/editor/use-diy-editor';
import { showGlobalToast } from '@/components/ui/toast-service';
import type { FineEditorTool } from '../index.type';

type TransformEditorOptions = Pick<ReturnType<typeof useDiyEditor>,
  'selectedElement' | 'activeTransformOverride' | 'beginElementGesture' |
  'updateSelectedTransform' | 'finishElementGesture' | 'flipSelectedElement' | 'toggleFillImage'
> & {
  workspaceMode: 'overview' | 'fine-editor';
  rulerMode: DiyEditorRulerMode;
  setRulerMode: (mode: DiyEditorRulerMode) => void;
  setActiveFineEditorTool: (tool: FineEditorTool) => void;
  setEditingTextElementId: (id: string | undefined) => void;
};

/**
 * 页面变换操作：草稿和手势事务由新领域 editor/use-editor-transform 持有。
 * 此处只保存一次精调会话内的缩放基准，并组织刻度尺/工具切换；
 * 不另建历史栈，翻转仍走领域原子提交临时 transform 的既有实现。
 */
export function useTransformEditor({
  selectedElement, activeTransformOverride, workspaceMode, rulerMode,
  setRulerMode, setActiveFineEditorTool, setEditingTextElementId,
  beginElementGesture, updateSelectedTransform, finishElementGesture,
  flipSelectedElement, toggleFillImage,
}: TransformEditorOptions) {
  const [fineEditorScaleBaselines, setFineEditorScaleBaselines] = useState<Record<string, number>>({});
  const selectedTransform =
    selectedElement && activeTransformOverride?.elementId === selectedElement.id
      ? activeTransformOverride.transform
      : selectedElement?.transform;

  // 首次选中记录宽度，后续缩放始终相对同一基准；退出精调才重置。
  useEffect(() => {
    if (workspaceMode !== 'fine-editor') {
      setFineEditorScaleBaselines({});
      return;
    }
    if (!selectedElement) return;
    setFineEditorScaleBaselines((current) => {
      if (current[selectedElement.id]) return current;
      return { ...current, [selectedElement.id]: selectedElement.type === 'text'
        ? Math.max(selectedElement.transform.width, 1)
        : (selectedElement.scaleBaseWidth ?? selectedElement.transform.width) };
    });
  }, [selectedElement, workspaceMode]);

  const rulerValue = rulerMode === 'rotate'
    ? (selectedTransform?.rotation ?? 0)
    : selectedElement && selectedTransform
      ? Math.max(DIY_EDITOR_MIN_SCALE, Math.min(DIY_EDITOR_MAX_SCALE,
          selectedTransform.width / Math.max(fineEditorScaleBaselines[selectedElement.id] ?? selectedTransform.width, 1)))
      : 1;

  /** 缩放保持原中心与宽高比例；旋转只更新角度，提交时序仍由 onEnd 驱动。 */
  const handleRulerChange = useCallback((value: number) => {
    if (!selectedElement || !selectedTransform) return;
    if (rulerMode === 'rotate') {
      updateSelectedTransform({ rotation: value });
      return;
    }
    const current = selectedTransform;
    const baselineWidth = Math.max(fineEditorScaleBaselines[selectedElement.id] ?? current.width, 1);
    const nextWidth = baselineWidth * value;
    const ratio = nextWidth / Math.max(current.width, 1);
    const nextHeight = current.height * ratio;
    updateSelectedTransform({
      width: nextWidth, height: nextHeight,
      x: current.x + (current.width - nextWidth) / 2,
      y: current.y + (current.height - nextHeight) / 2,
    });
  }, [fineEditorScaleBaselines, rulerMode, selectedElement, selectedTransform, updateSelectedTransform]);

  /** 先结束文字输入态，再切刻度尺与精修高亮，保留原顺序。 */
  const handleSelectFineEditorRulerMode = useCallback((nextMode: DiyEditorRulerMode) => {
    setEditingTextElementId(undefined);
    setRulerMode(nextMode);
    setActiveFineEditorTool(nextMode);
  }, [setActiveFineEditorTool, setEditingTextElementId, setRulerMode]);

  const handleDoubleTapFillImage = useCallback((elementId: string) => {
    const nextContentMode = toggleFillImage(elementId);
    if (nextContentMode === 'cover') showGlobalToast('已铺满画布，再次双击可还原');
    else if (nextContentMode === 'contain') showGlobalToast('已还原居中');
  }, [toggleFillImage]);

  return {
    selectedTransform, rulerValue, handleRulerChange, handleSelectFineEditorRulerMode,
    handleDoubleTapFillImage, beginElementGesture, updateSelectedTransform,
    finishElementGesture, flipSelectedElement,
  };
}
