import { resolveCachedDeviceAssetUri } from '@/features/app-cache/model-cache';
import type { DiyDraft } from '../document/types';
import { retainDiyCanvasVariants } from './canvas-variant-cache';
import { resolveDiyCanvasPreviewUri } from './canvas-preview-cache';
import { resolveDiyFlippedImageUri } from './flipped-image-cache';
import { resolveDiyCutoutOutline } from './cutout-outline';
import { resolveDiyLineArtInnerClip, toLineArtPreviewUri } from './line-art-inner-clip';

// 首页只持有当前草稿；导航后最多保留 10 秒，画布接手后立即释放桥接持有者。
let active: { draftId: string; handoff: () => void; claim: () => void } | undefined;

export function warmDiyDraftPreview(draft: DiyDraft) {
  const releaseOwner = retainDiyCanvasVariants();
  let transferred = false, disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const release = () => {
    if (disposed) return;
    disposed = true;
    if (timer) clearTimeout(timer);
    releaseOwner();
    if (active === lease) active = undefined;
  };
  const lease = {
    draftId: draft.draftId,
    handoff: () => { transferred = true; if (!timer) timer = setTimeout(release, 10000); },
    // 子画布 effect 已保留资源后再释放首页持有者。
    claim: () => { void Promise.resolve().then(release); },
  };
  active = lease;
  const assets = new Map(draft.assets.map(asset => [asset.id, asset.previewUri ?? asset.uri]));
  const elements = [...draft.scenes.background.elements, ...draft.scenes.foreground.elements];
  void Promise.allSettled(elements.filter(element => element.visible).map(async element => {
    const uri = element.type === 'image' || element.type === 'cutout' ? assets.get(element.assetId)
      : undefined;
    if (!uri || disposed) return;
    const flipped = await resolveDiyFlippedImageUri(uri, !!element.transform.flipX, !!element.transform.flipY);
    if (disposed) return;
    const preview = await resolveDiyCanvasPreviewUri(flipped);
    if (!disposed && element.type === 'cutout' && (element.outlineWidth ?? 0) > 0 && element.outlineColor) {
      await resolveDiyCutoutOutline(preview);
    }
  }));
  const product = draft.product;
  if (product.caseLineImageUri) {
    const uri = toLineArtPreviewUri(product.caseLineImageUri);
    void resolveCachedDeviceAssetUri(uri, { strategy: 'fast', priority: 'high' })
      .then(cached => disposed ? undefined : resolveDiyLineArtInnerClip(cached || uri, uri));
  }
  void Promise.allSettled([product.caseBaseImageUri, product.caseBackImageUri,
    product.caseRingImageUri, product.caseMaskImageUri].filter((uri): uri is string => !!uri)
    .map(async uri => {
      const cached = await resolveCachedDeviceAssetUri(uri, { strategy: 'fast', priority: 'high' });
      if (!disposed && cached) await resolveDiyCanvasPreviewUri(cached);
    }));
  return () => { if (!transferred) release(); };
}

export function handoffDiyDraftPreview(draftId?: string | null) {
  if (active?.draftId === draftId) active?.handoff();
}

export function claimDiyDraftPreview(draftId: string) {
  if (active?.draftId === draftId) active?.claim();
}
