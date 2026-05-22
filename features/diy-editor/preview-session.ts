type PreviewRouteSource = 'craft' | 'editor' | 'order';

export type PreviewSessionPayload = {
  source?: PreviewRouteSource;
  title?: string;
  imageUri?: string;
  modelUrl?: string;
  modelName?: string;
  brandName?: string;
  effectLabel?: string;
  materialLabel?: string;
  useModelPreview?: boolean;
  baseTextureUri?: string;
  caseMaterialTextureUri?: string;
  backgroundTextureUri?: string;
  backgroundLayerOpacity?: number;
  foregroundTextureUri?: string;
  texturesReady?: boolean;
  maskTextureUri?: string;
  allowZRotation?: boolean;
};

const previewSessionStore = new Map<string, PreviewSessionPayload>();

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
