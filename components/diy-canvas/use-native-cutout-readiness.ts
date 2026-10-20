import { useEffect } from 'react';
import type { ImageSourcePropType } from 'react-native';
import type { DiyElement } from '@/features/diy/document/types';
import { getDiyRenderedElement, type DiyCanvasPreview } from './rendered-element';
import { getCanvasImageNodeKey, getCanvasOutlineNodeKey, useCanvasNodeReadiness } from './use-canvas-node-readiness';

export const getNativeRingNodeKey = (source: ImageSourcePropType | undefined, above: boolean) =>
  JSON.stringify(['ring', above, source]);

/** 保留历史文件名；RN 导出必须等待每个图片、贴纸、描边和磁环节点，不能仅等 URI/描边。 */
export function useNativeCutoutReadiness({
  backgroundElements, foregroundElements, assetUriMap,
  showBackgroundLayer, showForegroundLayer, outlinePreview, activeTransformOverride,
  showRingLayer = false, ringAboveForeground = false, caseRingSource, onRenderReadyChange,
}: Pick<DiyCanvasPreview, 'outlinePreview' | 'activeTransformOverride'> & {
  backgroundElements: DiyElement[];
  foregroundElements: DiyElement[];
  assetUriMap: Record<string, string>;
  showBackgroundLayer: boolean;
  showForegroundLayer: boolean;
  showRingLayer?: boolean;
  ringAboveForeground?: boolean;
  caseRingSource?: ImageSourcePropType;
  onRenderReadyChange?: (ready: boolean) => void;
}) {
  const elements = [
    ...(showBackgroundLayer ? backgroundElements : []),
    ...(showForegroundLayer ? foregroundElements : []),
  ];
  const keys = elements.filter(element => element.visible).flatMap(source => {
    const element = getDiyRenderedElement(source, { outlinePreview, activeTransformOverride });
    if (element.type === 'text') return [];
    const uri = element.type === 'sticker' ? element.imageUri : assetUriMap[element.assetId];
    return [getCanvasImageNodeKey(element, uri),
      ...(element.type === 'cutout' && element.outlineWidth && element.outlineColor
        ? [getCanvasOutlineNodeKey(element, uri)] : [])];
  });
  if (showRingLayer && caseRingSource) keys.push(getNativeRingNodeKey(caseRingSource, ringAboveForeground));
  const { ready, onNodeState } = useCanvasNodeReadiness(keys);
  useEffect(() => { onRenderReadyChange?.(ready); }, [onRenderReadyChange, ready]);
  return onNodeState;
}
