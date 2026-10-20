import { useEffect, useState } from 'react';
import Svg, { G, Path } from 'react-native-svg';
import { useCanvasNodeReporter, type CanvasNodeStateChange } from './use-canvas-node-readiness';

import {
  resolveDiyCutoutOutline,
  type DiyCutoutOutline as DiyCutoutOutlineData,
} from '@/features/diy/image/cutout-outline';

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
  /** 展示/印刷导出均等待异步 Alpha 轮廓提交；未解析成功时由截图队列超时。 */
  onReady?: (uri: string) => void;
  nodeKey?: string;
  onNodeState?: CanvasNodeStateChange;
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

/** URI 变化时清空旧轮廓；取消标记只阻断旧结果回写，不取消共享解析任务。 */
export function useDiyCutoutOutline(uri?: string) {
  const [result, setResult] = useState<{ uri?: string; outline?: DiyCutoutOutlineData }>();

  useEffect(() => {
    let cancelled = false;
    setResult(undefined);

    resolveDiyCutoutOutline(uri).then((resolved) => {
      if (!cancelled) {
        setResult({ uri, outline: resolved });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [uri]);

  // URI 切换的首个 render 不能把旧轮廓报告为新素材已就绪。
  return result?.uri === uri ? result?.outline : undefined;
}

/** 可见 SVG 与双端高清 RN 导出共用 alpha 轮廓；后绘制的原图遮住描边内半侧。 */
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
  onReady,
  nodeKey,
  onNodeState,
}: DiyCutoutOutlineProps) {
  const reportReady = useCanvasNodeReporter(nodeKey, onNodeState);
  const outline = useDiyCutoutOutline(uri);
  useEffect(() => {
    if (outline && uri && outlineWidth > 0 && width > 0 && height > 0) {
      reportReady();
      onReady?.(uri);
    }
  }, [outline, uri, onReady, reportReady, outlineWidth, width, height]);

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
