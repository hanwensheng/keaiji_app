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
  printImg1Uri?: string;
  printImg2Uri?: string;
  hasForegroundContent?: boolean;
};

export type DiyPreviewTextures = {
  backgroundTextureUri?: string;
  backgroundLayerOpacity: number;
  foregroundTextureUri?: string;
  foregroundTextureUnderRing?: boolean;
};

const previewSessionStore = new Map<string, PreviewSessionPayload>();

export function buildDiyPreviewTextures({
  craftMode,
  printImg1Uri,
  printImg2Uri,
  hasForegroundContent,
}: DiyPreviewTextureInput): DiyPreviewTextures {
  if (craftMode !== 'dual') {
    return {
      backgroundLayerOpacity: 1,
      foregroundTextureUri: printImg1Uri,
    };
  }

  const shouldUseForeground = hasForegroundContent ?? Boolean(printImg2Uri);

  if (!shouldUseForeground) {
    return {
      backgroundLayerOpacity: 1,
      foregroundTextureUri: printImg1Uri,
      foregroundTextureUnderRing: true,
    };
  }

  return {
    backgroundTextureUri: printImg1Uri,
    backgroundLayerOpacity: 1,
    foregroundTextureUri: printImg2Uri,
  };
}

function buildPreviewSessionId() {
  return `preview_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createPreviewSession(payload: PreviewSessionPayload) {
  const sessionId = buildPreviewSessionId();
  previewSessionStore.set(sessionId, payload);
  return sessionId;
}

export function readPreviewSession(sessionId?: string | null) {
  if (!sessionId) {
    return null;
  }

  return previewSessionStore.get(sessionId) ?? null;
}

export function deletePreviewSession(sessionId?: string | null) {
  if (!sessionId) {
    return;
  }

  previewSessionStore.delete(sessionId);
}
