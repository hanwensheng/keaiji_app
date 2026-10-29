import { memo, useMemo, useRef } from 'react';
import { Platform, Pressable, View, type GestureResponderEvent } from 'react-native';

import { getDiyCanvasHitElements, hitTestDiyCanvasElement } from '@/features/diy/document/queries';
import type { DiyElement } from '@/features/diy/document/types';
import { DiyEditorSelectionOverlay } from './canvas-selection-overlay';

type CanvasInteractionProps = {
  backgroundElements: DiyElement[];
  foregroundElements: DiyElement[];
  selectedElementForOverlay?: DiyElement;
  interactiveSceneKey?: DiyElement['scene'];
  showBackgroundLayer: boolean;
  showForegroundLayer: boolean;
  transparentBackground: boolean;
  /** 逻辑坐标到显示坐标的映射；Y 支持独立比例，偏移只加一次。 */
  renderScale: number;
  renderScaleY: number;
  interactionScale: number;
  canvasOffsetX: number;
  canvasOffsetY: number;
  onPressElement: (element: DiyElement) => void;
  onPressEmpty: () => void;
  onBeginGesture: () => void;
  onUpdateTransform: (patch: Partial<DiyElement['transform']>) => void;
  onFinishGesture: () => void;
  onDeleteSelected?: () => void;
  onSelectTransformMode?: (mode: 'scale' | 'rotate') => void;
  onPressSelectedText?: () => void;
  onDoubleTapFillImage?: (elementId: string) => void;
  /** 原生矩形命中失败时使用单画布几何命中回退。 */
  hitTestVariant?: 'pressable' | 'geometry';
};

/**
 * 原生命中与选中浮层的唯一宿主。图层顺序决定触摸层级，失焦只隐藏浮层，
 * 不卸载原生节点和手势 handler；Android 按下选中防护在设备替代门禁前保留。
 * 不写草稿、不绘制模板；手势仍通过页面唯一编辑状态写回。
 */
export const DiyCanvasInteractionLayer = memo(function DiyCanvasInteractionLayer({
  backgroundElements, foregroundElements, selectedElementForOverlay, interactiveSceneKey,
  showBackgroundLayer, showForegroundLayer, transparentBackground,
  renderScale, renderScaleY, interactionScale, canvasOffsetX, canvasOffsetY,
  onPressElement, onPressEmpty, onBeginGesture, onUpdateTransform, onFinishGesture,
  onDeleteSelected, onSelectTransformMode, onPressSelectedText, onDoubleTapFillImage,
  hitTestVariant = 'pressable',
}: CanvasInteractionProps) {
  // 命中与绘制保持同一底→顶顺序，不按类型分组。选中浮层也必须遵循
  // 该顺序，否则已选图片的手势区域会挡住视觉上置顶的文字。
  // 此处合并旧 androidHitTargetElements，不撤销它的首次点击防护：真实
  // Pressable 常驻、稳定 key、选中仅关闭点击，Android 仍在 onPressIn 选中。
  // 本批修复重叠层级，不代表已在设备证明所有首次点选/原生提交时序问题消失。
  const hitTargetElements = useMemo(() => getDiyCanvasHitElements({
    backgroundElements, foregroundElements, interactiveSceneKey,
    showBackgroundLayer, showForegroundLayer,
  }), [backgroundElements, foregroundElements, interactiveSceneKey, showBackgroundLayer, showForegroundLayer]);
  const selectionHitZIndex = Math.max(0,
    hitTargetElements.findIndex((element) => element.id === selectedElementForOverlay?.id),
  ) + 1;

  // 选中浮层常驻：用 ref 记录最近一次"可见选中"的元素。失焦/重新选中只切换 hidden
  // 与 geometry，不卸载/重建浮层原生子树与 RNGH handler，避免冷启动后首次取焦时
  // 现场创建原生节点（Android 明显慢一拍）以及每次切换的挂载/卸载抖动。
  const persistedOverlayElementRef = useRef<DiyElement | undefined>(undefined);
  if (
    selectedElementForOverlay &&
    selectedElementForOverlay.visible &&
    persistedOverlayElementRef.current?.id !== selectedElementForOverlay.id
  ) {
    persistedOverlayElementRef.current = selectedElementForOverlay;
  }
  const overlayHasSelection = Boolean(selectedElementForOverlay && selectedElementForOverlay.visible);
  const overlayElement = overlayHasSelection
    ? selectedElementForOverlay
    : persistedOverlayElementRef.current;
  const handleGeometryPressIn = (event: GestureResponderEvent) => {
    if (renderScale <= 0 || renderScaleY <= 0) return;
    const x = (event.nativeEvent.locationX - canvasOffsetX) / renderScale;
    const y = (event.nativeEvent.locationY - canvasOffsetY) / renderScaleY;
    // 临时手势尚未落盘时，选中元素须按当前显示位置命中。
    const elements = hitTargetElements.map((element) =>
      element.id === selectedElementForOverlay?.id ? selectedElementForOverlay : element);
    const element = hitTestDiyCanvasElement(elements, { x, y });
    if (element) onPressElement(element);
    else onPressEmpty();
  };

  // 命中目标与浮层共享宿主，触摸排序遵循混合图层顺序。
  // 目标常驻，只切 pointerEvents；导出不生成命中目标。
  // 不按 selectedId 过滤 map，避免失焦重选时重建节点导致首次点击落空。
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', inset: 0, zIndex: 2 }}>
      {interactiveSceneKey && !transparentBackground ? (
        <Pressable
          collapsable={false}
          accessibilityLabel="画布空白区域"
          onPress={onPressEmpty}
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 0,
            backgroundColor: 'rgba(0,0,0,0.001)',
          }}
        />
      ) : null}
      {interactiveSceneKey && !transparentBackground ? hitTargetElements.map((element, index) => {
        const isSelected = element.id === selectedElementForOverlay?.id;
        // 几何层位于浮层下方；视觉上高于选中层的节点仍须常驻于浮层上方，
        // 否则已选底层的手势宿主会吃掉上层图片/文字的点击。
        const usesNativeTarget = hitTestVariant === 'pressable' ||
          (overlayHasSelection && index + 1 > selectionHitZIndex);
        const disabled = isSelected || !usesNativeTarget;
        return (
          <Pressable
            key={element.id}
            collapsable={false}
            pointerEvents={disabled ? 'none' : 'auto'}
            accessibilityRole="button"
            accessibilityLabel={element.type === 'text' ? element.text : element.name}
            disabled={disabled}
            // Android 按下即选中，避免等抬手识别造成慢一拍；不是按住直接拖拽，
            // 拖动由选中浮层接管。后续统一 SVG 也不能直接删掉此原生命中边界。
            // iOS 保留点击完成时选中。
            onPressIn={Platform.OS === 'android' ? () => onPressElement(element) : undefined}
            onPress={Platform.OS !== 'android' ? () => onPressElement(element) : undefined}
            style={{
              position: 'absolute',
              left: canvasOffsetX + element.transform.x * renderScale,
              top: canvasOffsetY + element.transform.y * renderScaleY,
              width: element.transform.width * renderScale,
              height: element.transform.height * renderScaleY,
              transform: [{ rotate: `${element.transform.rotation}deg` }],
              zIndex: index + 1,
              backgroundColor: 'rgba(0,0,0,0.001)',
            }}
          />
        );
      }) : null}
      {interactiveSceneKey && !transparentBackground && hitTestVariant === 'geometry' ? (
        <Pressable
          collapsable={false}
          accessibilityRole="button"
          accessibilityLabel="画布几何命中"
          onPressIn={handleGeometryPressIn}
          style={{
            position: 'absolute',
            // locationX/Y 相对于整个交互视口，减一次壳体偏移即可得到逻辑坐标。
            // 壳体之外仍允许点选越界素材；页面的编辑视口负责最终裁剪。
            inset: 0,
            zIndex: 0,
            backgroundColor: 'rgba(0,0,0,0.001)',
          }}
        />
      ) : null}

      {overlayElement ? (
        <DiyEditorSelectionOverlay
          bodyZIndex={selectionHitZIndex}
          controlsZIndex={hitTargetElements.length + 1}
          element={overlayElement}
          renderScale={renderScale}
          gestureScale={interactionScale}
          offsetX={canvasOffsetX}
          offsetY={canvasOffsetY}
          hidden={!overlayHasSelection}
          disabled={
            !overlayHasSelection ||
            overlayElement.locked ||
            (interactiveSceneKey ? overlayElement.scene !== interactiveSceneKey : false)
          }
          onBeginGesture={onBeginGesture}
          onUpdateTransform={onUpdateTransform}
          onFinishGesture={onFinishGesture}
          onDelete={onDeleteSelected}
          onSelectTransformMode={onSelectTransformMode}
          onPressSelectedText={
            overlayElement.type === 'text'
              ? onPressSelectedText
              : undefined
          }
          onDoubleTap={
            overlayElement.type === 'image'
              ? () => onDoubleTapFillImage?.(overlayElement.id)
              : undefined
          }
        />
      ) : null}
    </View>
  );
});
