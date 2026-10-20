import type { DiySceneKey } from '../document/types';

type PreviewRouteSource = 'craft' | 'editor' | 'order';

export type PreviewSessionPayload = {
  source?: PreviewRouteSource;
  title?: string;
  imageUri?: string;
  modelUrl?: string;
  modelName?: string;
  brandName?: string;
  brandLogoUri?: string;
  effectLabel?: string;
  materialLabel?: string;
  useModelPreview?: boolean;
  baseTextureUri?: string;
  caseMaterialTextureUri?: string;
  backgroundTextureUri?: string;
  backgroundLayerOpacity?: number;
  foregroundTextureUri?: string;
  foregroundTextureUnderRing?: boolean;
  /** 磁环线稿；Viewer 与前景设计图合成后映射到 foreground mesh。 */
  ringTextureUri?: string;
  texturesReady?: boolean;
  maskTextureUri?: string;
  allowZRotation?: boolean;
};

export type DiyPreviewTextureInput = {
  craftMode?: 'single' | 'dual' | string;
  previewBackgroundTextureUri?: string;
  previewForegroundTextureUri?: string;
  printImg1Uri?: string;
  printImg2Uri?: string;
  hasForegroundContent?: boolean;
  /** 编辑器总览和精调均传当前场景；首页/订单不传，保留完整成品映射。 */
  activeScene?: DiySceneKey;
};

export type DiyPreviewTextures = {
  backgroundTextureUri?: string;
  backgroundLayerOpacity: number;
  foregroundTextureUri?: string;
  foregroundTextureUnderRing?: boolean;
};

const previewSessionStore = new Map<string, { payload: PreviewSessionPayload; dispose?: () => void }>();

export function buildDiyPreviewTextures({
  craftMode,
  previewBackgroundTextureUri,
  previewForegroundTextureUri,
  printImg1Uri,
  printImg2Uri,
  hasForegroundContent,
  activeScene,
}: DiyPreviewTextureInput): DiyPreviewTextures {
  // 新草稿使用展示纹理；已有草稿继续兼容已生成的高清印刷图。
  const background = previewBackgroundTextureUri ?? printImg1Uri;
  const foreground = previewForegroundTextureUri ?? (craftMode === 'dual' ? printImg2Uri : printImg1Uri);
  if (craftMode !== 'dual') {
    return {
      backgroundLayerOpacity: 1,
      foregroundTextureUri: foreground,
    };
  }

  if (activeScene === 'background') {
    return { backgroundTextureUri: background, backgroundLayerOpacity: 1 };
  }

  const shouldUseForeground = hasForegroundContent ?? Boolean(foreground);

  if (!shouldUseForeground) {
    return {
      backgroundLayerOpacity: 1,
      foregroundTextureUri: background,
      foregroundTextureUnderRing: true,
    };
  }

  return {
    backgroundTextureUri: background,
    backgroundLayerOpacity: 1,
    foregroundTextureUri: foreground,
  };
}

function buildPreviewSessionId() {
  return `preview_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createPreviewSession(payload: PreviewSessionPayload, dispose?: () => void) {
  const sessionId = buildPreviewSessionId();
  previewSessionStore.set(sessionId, { payload, dispose });
  return sessionId;
}

export function readPreviewSession(sessionId?: string | null) {
  if (!sessionId) {
    return null;
  }

  return previewSessionStore.get(sessionId)?.payload ?? null;
}

export function deletePreviewSession(sessionId?: string | null) {
  if (!sessionId) {
    return;
  }

  const session = previewSessionStore.get(sessionId);
  previewSessionStore.delete(sessionId);
  // 先删除再释放，重复返回/卸载只能释放一次。首页的持久文件没有 dispose。
  session?.dispose?.();
}

export function clearPreviewSessions() {
  for (const id of previewSessionStore.keys()) deletePreviewSession(id);
}
