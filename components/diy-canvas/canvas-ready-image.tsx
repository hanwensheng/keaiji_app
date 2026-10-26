import { Image, type ImageProps } from 'react-native';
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
 * Image.getSize 走同一原生解码路径，作为就绪信号补偿；节点实例仍由
 * useCanvasNodeReporter 校验，换源或卸载后的晚到结果不会污染新节点。
 */
function useImageSizeFallback(
  source: ImageProps['source'] | SvgImageProps['href'],
  reportReady: () => void,
) {
  useEffect(() => {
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
