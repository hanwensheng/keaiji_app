import { useId } from 'react';
import { ActivityIndicator, Animated, Text, View } from 'react-native';
import Svg, { Defs, G, Mask } from 'react-native-svg';
import type { DiyDraft } from '@/features/diy/document/types';
import { getOverviewPlaceholderTextures } from '@/features/diy/export/overview-placeholder';
import { isDiyExportFileAvailable } from '@/features/diy/export/files';
import { shouldShowDiyRingLayer } from '@/features/diy/document/queries';
import { useOverviewTransition } from './use-overview-transition';
import { CanvasReadySvgImage } from '@/components/diy-canvas/canvas-ready-image';
import { useCanvasNodeReadiness } from '@/components/diy-canvas/use-canvas-node-readiness';
import { useCanvasCommittedReady } from '@/components/diy-canvas/use-canvas-committed-ready';

/** 仅盖住正在准备的可见总览，位于截图目标之外；按当前场景、参考透明度与磁环顺序合成。 */
export function OverviewDesignPlaceholder({ draft, width, height, ready }: { draft: DiyDraft; width: number; height: number; ready: boolean }) {
  const maskId = 'overview-placeholder-' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const textures = getOverviewPlaceholderTextures(draft, isDiyExportFileAvailable);
  const dual = draft.product.craftMode === 'dual';
  const showForeground = !dual || draft.activeScene === 'foreground';
  const back = draft.product.caseBackImageUri ?? draft.product.caseBaseImageUri;
  const baseSource = back ? { uri: back } : require('@/assets/images/default-phone.png');
  const ring = shouldShowDiyRingLayer(draft) ? draft.product.caseRingImageUri : undefined;
  const { hidden, opacity, showRecovery } = useOverviewTransition(ready);
  const entries = [
    ['base', baseSource], ['mask', baseSource],
    ...(dual && textures ? [['background', { uri: textures.background }]] : []),
    ...(showForeground && textures ? [['foreground', { uri: textures.foreground }]] : []),
    ...(ring ? [['ring', { uri: ring }]] : []),
    ...(draft.product.caseMaskImageUri ? [['overlay', { uri: draft.product.caseMaskImageUri }]] : []),
  ] as const;
  const nodeKeys = entries.map(([role, source]) => JSON.stringify([role, source]));
  const { ready: imagesReady, onNodeState } = useCanvasNodeReadiness(textures ? nodeKeys : []);
  const texturesReady = useCanvasCommittedReady(Boolean(textures) && imagesReady, JSON.stringify(nodeKeys));
  const template = (role: string, source: { uri?: string } | number) =>
    <CanvasReadySvgImage nodeKey={JSON.stringify([role, source])} onNodeState={onNodeState}
      href={source} width={width} height={height} preserveAspectRatio="none" />;
  if (hidden) return null;
  return (
    <Animated.View pointerEvents="none" style={{ opacity, position: 'absolute', left: 0, top: 0, width, height,
      backgroundColor: '#F6F6F6', alignItems: 'center', justifyContent: 'center' }}>
      {textures ? <Svg width={width} height={height} >
        <Defs><Mask id={maskId} x={0} y={0} width={width} height={height} maskType="alpha"
          maskUnits="userSpaceOnUse">{template('mask', baseSource)}</Mask></Defs>
        {template('base', baseSource)}
        <G mask={'url(#' + maskId + ')'}>
          {dual ? <G opacity={showForeground ? draft.scenes.foreground.backgroundOpacity : 1}>{template('background', { uri: textures.background })}</G> : null}
          {dual ? ring ? template('ring', { uri: ring }) : null : null}
          {showForeground ? template('foreground', { uri: textures.foreground }) : null}
          {!dual ? ring ? template('ring', { uri: ring }) : null : null}
        </G>
        {draft.product.caseMaskImageUri ? template('overlay', { uri: draft.product.caseMaskImageUri }) : null}
      </Svg> : null}
      {!texturesReady ? <View style={{ position: 'absolute', inset: 0, backgroundColor: '#F6F6F6', alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: width * 0.9, height: height * 0.96, borderRadius: width * 0.12,
        borderWidth: 1, borderColor: '#DADADA', alignItems: 'center', justifyContent: 'center' }}>
        {showRecovery ? <>
          <ActivityIndicator color="#777777" />
          <Text style={{ marginTop: 12, color: '#777777', fontSize: 13 }}>正在恢复设计</Text>
        </> : null}
        </View>
      </View> : null}
    </Animated.View>
  );
}
