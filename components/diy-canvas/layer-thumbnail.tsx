import { memo } from 'react';
import Svg from 'react-native-svg';

import type { DiyElement } from '@/features/diy/document/types';
import { DiyCanvasSvgElement } from './canvas-svg-element';

/** 缩略图与画布共用字形、描边、填充模式和镜像绘制，取完整旋转外框。 */
export const DiyLayerThumbnail = memo(function DiyLayerThumbnail({
  element, uri, size,
}: { element: DiyElement; uri?: string; size: number }) {
  const { width, height, rotation } = element.transform;
  const outline = (element.outlineWidth ?? 0) * (element.type === 'text' ? element.textScale ?? 1 : 1);
  const radians = rotation * Math.PI / 180;
  const outerWidth = width + outline * 2;
  const outerHeight = height + outline * 2;
  const boundsWidth = Math.abs(Math.cos(radians)) * outerWidth + Math.abs(Math.sin(radians)) * outerHeight;
  const boundsHeight = Math.abs(Math.sin(radians)) * outerWidth + Math.abs(Math.cos(radians)) * outerHeight;
  const edge = Math.max(1, boundsWidth, boundsHeight) * 1.1;
  const thumbnailElement = { ...element, transform: { ...element.transform, x: -width / 2, y: -height / 2 } };

  return (
    <Svg pointerEvents="none" width={size} height={size} viewBox={`${-edge / 2} ${-edge / 2} ${edge} ${edge}`}>
      <DiyCanvasSvgElement
        element={thumbnailElement}
        uri={uri}
        layerOpacity={1}
        keyPrefix="layer-thumbnail"
        imageFlipBaked={false}
      />
    </Svg>
  );
});
