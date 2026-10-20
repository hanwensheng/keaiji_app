import { Image, type ImageProps } from 'react-native';
import { Image as SvgImage, type ImageProps as SvgImageProps } from 'react-native-svg';
import { useCanvasNodeReporter, type CanvasNodeStateChange } from './use-canvas-node-readiness';

type ReadinessProps = { nodeKey: string; onNodeState?: CanvasNodeStateChange };

export function CanvasReadyImage({ nodeKey, onNodeState, onLoad, ...props }: ImageProps & ReadinessProps) {
  const reportReady = useCanvasNodeReporter(nodeKey, onNodeState);
  return <Image key={nodeKey} {...props} onLoad={event => { reportReady(); onLoad?.(event); }} />;
}

export function CanvasReadySvgImage({ nodeKey, onNodeState, onLoad, ...props }: SvgImageProps & ReadinessProps) {
  const reportReady = useCanvasNodeReporter(nodeKey, onNodeState);
  return <SvgImage key={nodeKey} {...props} onLoad={event => { reportReady(); onLoad?.(event); }} />;
}
