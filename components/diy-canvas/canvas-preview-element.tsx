import { memo, useCallback, useEffect, useRef } from 'react';
import { G } from 'react-native-svg';

import { retainDiyCanvasVariants } from '@/features/diy/image/canvas-variant-cache';
import { DiyCanvasSvgElement, type CanvasSvgElementProps } from './canvas-svg-element';
import { getCanvasImageNodeKey, getCanvasOutlineNodeKey, getSvgImageRevision, useCanvasNodeReadiness, type CanvasNodeStateChange } from './use-canvas-node-readiness';

function frameKey({ element, uri, keyPrefix }: CanvasSvgElementProps) {
  return getCanvasImageNodeKey(element, uri, getSvgImageRevision(element, keyPrefix));
}

/** 仅编辑预览保留上一张已加载图片；高清导出直接使用 SVG 元素及其就绪门禁。 */
export const DiyCanvasPreviewElement = memo(function DiyCanvasPreviewElement(props: CanvasSvgElementProps) {
  const { element, uri, keyPrefix, layerOpacity } = props;
  const displayedRef = useRef<CanvasSvgElementProps | undefined>(undefined);
  const displayed = displayedRef.current;
  const imageKey = frameKey(props);
  const outlineKey = element.type === 'cutout' && element.outlineWidth && element.outlineColor
    ? getCanvasOutlineNodeKey(element, uri, keyPrefix) : undefined;
  const { ready: nodesReady, onNodeState } = useCanvasNodeReadiness([imageKey, ...(outlineKey ? [outlineKey] : [])]);
  const ready = Boolean(uri) && nodesReady;
  const reportNodeState = props.onNodeState;
  const handleNodeState = useCallback<CanvasNodeStateChange>((key, instance, state) => {
    onNodeState(key, instance, state);
    reportNodeState?.(key, instance, state);
  }, [onNodeState, reportNodeState]);
  const replacing = Boolean(displayed && frameKey(displayed) !== imageKey);
  const waitingForReplacement = replacing && !ready;
  // 翻转变体切换期间旧图仍在原生节点中，必须保护旧派生文件直到新图接管。
  useEffect(() => waitingForReplacement ? retainDiyCanvasVariants() : undefined, [waitingForReplacement]);
  useEffect(() => {
    // 只记录已提交的显示快照；拖动每帧不再为备份触发第二次 React 渲染。
    if (ready) displayedRef.current = props;
  }, [ready, props]);

  return (
    <G>
      {replacing && !ready && displayed ? (
        <DiyCanvasSvgElement
          key={frameKey(displayed)}
          {...displayed}
          layerOpacity={layerOpacity}
          onNodeState={undefined}
        />
      ) : null}
      <DiyCanvasSvgElement
        key={imageKey}
        {...props}
        layerOpacity={(!displayed || replacing) && !ready ? 0 : layerOpacity}
        onNodeState={handleNodeState}
      />
    </G>
  );
});
