import { Image, Platform, type ImageProps } from 'react-native';
import { Image as SvgImage, type ImageProps as SvgImageProps } from 'react-native-svg';
import { useEffect } from 'react';
import { useCanvasNodeReporter, type CanvasNodeStateChange } from './use-canvas-node-readiness';

type ReadinessProps = { nodeKey: string; onNodeState?: CanvasNodeStateChange };

export function CanvasReadyImage({ nodeKey, onNodeState, onLoad, ...props }: ImageProps & ReadinessProps) {
  const reportReady = useCanvasNodeReporter(nodeKey, onNodeState);
  useImageSizeFallback(props.source, reportReady);
  return <Image key={nodeKey} {...props} onLoad={event => { reportReady(); onLoad?.(event); }} />;
}

export function CanvasReadySvgImage({ nodeKey, onNodeState, onLoad, href, ...props }: SvgImageProps & ReadinessProps) {
  const reportReady = useCanvasNodeReporter(nodeKey, onNodeState);
  useImageSizeFallback(href, reportReady);
  return <SvgImage key={nodeKey} {...props} href={href} onLoad={event => { reportReady(); onLoad?.(event); }} />;
}

/**
 * Android/react-native-svg 在命中已解码缓存时偶尔不派发 onLoad。
 * 仅 Android 保留尺寸查询补偿。iOS 尺寸查询完成不代表当前绘制节点已装载
 * 位图，必须等待该节点 onLoad，再由宿主等待绘制帧后截图。
 */
function useImageSizeFallback(
  source: ImageProps['source'] | SvgImageProps['href'],
  reportReady: () => void,
) {
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const uri = typeof source === 'string'
      ? source
      : source && typeof source === 'object' && 'uri' in source
        ? source.uri
        : undefined;
    if (!uri) return;
    let active = true;
    Image.getSize(uri, (width, height) => {
      if (active && width > 0 && height > 0) reportReady();
    }, () => undefined);
    return () => { active = false; };
  }, [reportReady, source]);
}
