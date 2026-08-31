import { useEffect, useState } from 'react';
import Svg, { G, Path } from 'react-native-svg';

import {
  resolveDiyCutoutOutline,
  type DiyCutoutOutline as DiyCutoutOutlineData,
} from '@/features/diy-editor/cutout-outline';

type DiyCutoutOutlineProps = {
  uri?: string;
  width: number;
  height: number;
  x?: number;
  y?: number;
  outlineWidth: number;
  color: string;
  contentMode: 'cover' | 'contain';
  asSvgLayer?: boolean;
};

function getOutlinePlacement(
  outline: DiyCutoutOutlineData,
  width: number,
  height: number,
  contentMode: 'cover' | 'contain',
) {
  // 必须与 Image/SvgImage 的 contain/cover 规则一致，否则描边会与抠图错位。
  const scale =
    contentMode === 'cover'
      ? Math.max(width / outline.width, height / outline.height)
      : Math.min(width / outline.width, height / outline.height);

  return {
    scale,
    offsetX: (width - outline.width * scale) / 2,
    offsetY: (height - outline.height * scale) / 2,
  };
}

export function useDiyCutoutOutline(uri?: string) {
  const [outline, setOutline] = useState<DiyCutoutOutlineData>();

  useEffect(() => {
    let cancelled = false;
    setOutline(undefined);

    resolveDiyCutoutOutline(uri).then((resolved) => {
      if (!cancelled) {
        setOutline(resolved);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [uri]);

  return outline;
}

/** iOS 原生画布和 Android 共享 SVG 画布共用同一条 alpha 轮廓。 */
export function DiyCutoutOutline({
  uri,
  width,
  height,
  x = 0,
  y = 0,
  outlineWidth,
  color,
  contentMode,
  asSvgLayer = false,
}: DiyCutoutOutlineProps) {
  const outline = useDiyCutoutOutline(uri);

  if (!outline || outlineWidth <= 0 || width <= 0 || height <= 0) {
    return null;
  }

  const { scale, offsetX, offsetY } = getOutlinePlacement(outline, width, height, contentMode);
  const path = (
    <G transform={`translate(${x} ${y})`}>
      <G transform={`translate(${offsetX} ${offsetY}) scale(${scale})`}>
        <Path
          d={outline.path}
          fill="none"
          stroke={color}
          // 原图会盖住路径内侧的一半，因此 stroke 需要是用户可见粗细的两倍。
          strokeWidth={(outlineWidth * 2) / scale}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </G>
    </G>
  );

  if (asSvgLayer) {
    return path;
  }

  return (
    <Svg
      pointerEvents="none"
      width={width + outlineWidth * 2}
      height={height + outlineWidth * 2}
      style={{ position: 'absolute', left: -outlineWidth, top: -outlineWidth, overflow: 'visible' }}>
      <G transform={`translate(${outlineWidth} ${outlineWidth})`}>{path}</G>
    </Svg>
  );
}
