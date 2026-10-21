import { useEffect, useState } from 'react';
import Svg, { G, Path } from 'react-native-svg';
import { useCanvasNodeReporter, type CanvasNodeStateChange } from './use-canvas-node-readiness';

import {
  resolveDiyCutoutOutline,
  getCachedDiyCutoutOutline,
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
  /** 待切换预览在路径自身隐藏；不影响轮廓解析与就绪回报。 */
  opacity?: number;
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

/** 副本首帧复用已解析轮廓；换 URI 不显示旧结果，取消只阻断旧任务回写。 */
export function useDiyCutoutOutline(uri?: string) {
  const [result, setResult] = useState<{ uri?: string; outline?: DiyCutoutOutlineData }>();

  useEffect(() => {
    let cancelled = false;
    const cached = getCachedDiyCutoutOutline(uri);
    if (cached) {
      // 共享任务可能恰好在 render 与 effect 之间完成，仍需通知当前实例重绘。
      setResult({ uri, outline: cached });
      return;
    }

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
  return getCachedDiyCutoutOutline(uri) ?? (result?.uri === uri ? result?.outline : undefined);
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
  opacity = 1,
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
          opacity={opacity}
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
