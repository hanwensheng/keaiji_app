import { useEffect, useMemo, useState } from 'react';
import { Image, View } from 'react-native';
import { DiyEditorCanvas } from '@/components/diy-canvas/canvas';
import type { DiyDraft } from '@/features/diy/document/types';
import { shouldShowDiyRingLayer } from '@/features/diy/document/queries';
import { restoreCachedDiyFont } from '@/features/diy/font/repository';

const noop = () => undefined;

/** 合成图只是派生缓存；缺失或读取失败时按持久化图层展示完整设计。 */
export function DraftThumbnail({ draft, width, height }: { draft: DiyDraft; width: number; height: number }) {
  const uri = draft.exports.renderedPreviewUri;
  const [failedUri, setFailedUri] = useState<string>();
  const [fontRevision, setFontRevision] = useState(0);
  const families = JSON.stringify([...new Set(Object.values(draft.scenes).flatMap(scene =>
    scene.elements.flatMap(element => element.type === 'text' && element.fontFamily ? [element.fontFamily] : [])))].sort());
  useEffect(() => {
    let active = true;
    const fonts: string[] = JSON.parse(families);
    if (fonts.length) void Promise.all(fonts.map(font => restoreCachedDiyFont(font).catch(() => undefined)))
      .then(() => { if (active) setFontRevision(value => value + 1); });
    return () => { active = false; };
  }, [families]);
  const assets = useMemo(() => Object.fromEntries(draft.assets.map(asset => [asset.id, asset.previewUri ?? asset.uri])), [draft.assets]);
  return <View pointerEvents="none" style={{ width, height, overflow: 'hidden', borderRadius: 8, backgroundColor: '#F2F2F4' }}>
    {uri && uri !== failedUri ? <Image key={uri} source={{ uri }} resizeMode="contain" fadeDuration={0}
      onError={() => setFailedUri(uri)} style={{ width, height }} /> : <DiyEditorCanvas
      key={draft.draftId + ':' + fontRevision}
      backgroundScene={draft.scenes.background} foregroundScene={draft.scenes.foreground} assetUriMap={assets}
      renderWidth={width} renderHeight={height}
      showBackgroundLayer={draft.product.craftMode === 'dual'} showForegroundLayer
      backgroundLayerOpacity={1} showCaseOverlay
      showRingLayer={shouldShowDiyRingLayer(draft)} ringAboveForeground={draft.product.craftMode === 'single'}
      caseBaseImageUri={draft.product.caseBaseImageUri} caseBackImageUri={draft.product.caseBackImageUri}
      caseMaskImageUri={draft.product.caseMaskImageUri} caseRingImageUri={draft.product.caseRingImageUri}
      // 与总览/成品图一致：使用机身底图和镜头遮罩，不传精调编辑用的线稿图。
      onPressElement={noop} onPressEmpty={noop} onBeginGesture={noop} onUpdateTransform={noop} onFinishGesture={noop}
    />}
  </View>;
}
