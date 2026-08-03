import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { loadDiyDraft, saveDiyDraft } from '@/features/diy-editor/repository';

export type OrderShowModelExportSource = {
  draftId: string;
  modelUrl: string;
  baseTextureUri?: string;
  caseMaterialTextureUri?: string;
  backgroundTextureUri?: string;
  backgroundLayerOpacity?: number;
  foregroundTextureUri?: string;
};

type OrderShowModelExportJob = OrderShowModelExportSource & {
  requestId: string;
  retryCount: number;
  signature: string;
  status: 'queued' | 'exporting' | 'uploading' | 'retry-waiting';
};

const MAX_RETRY_COUNT = 5;
const EXPORT_TIMEOUT_MS = 90000;
const STORAGE_KEY = 'order.show-model-export-job.v1';
const listeners = new Set<() => void>();
let activeJob: OrderShowModelExportJob | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let restorePromise: Promise<void> | null = null;

export function createOrderShowModelSignature(source: Omit<OrderShowModelExportSource, 'draftId'>) {
  return [
    source.modelUrl,
    source.baseTextureUri ?? '',
    source.caseMaterialTextureUri ?? '',
    source.backgroundTextureUri ?? '',
    source.backgroundLayerOpacity ?? 1,
    source.foregroundTextureUri ?? '',
  ].join('|');
}

function emit() {
  listeners.forEach((listener) => listener());
}

function persistJob() {
  if (!activeJob) {
    return AsyncStorage.removeItem(STORAGE_KEY);
  }

  return AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      ...activeJob,
      // A WebView/exporter cannot survive process termination. Resume from a clean export on next launch.
      status: 'queued',
    })
  );
}

function setActiveJob(nextJob: OrderShowModelExportJob | null) {
  activeJob = nextJob;
  void persistJob().catch(() => undefined);
  emit();
}

function getSnapshot() {
  return activeJob;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useOrderShowModelExportJob() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function restoreOrderShowModelExportJob() {
  if (restorePromise) {
    return restorePromise;
  }

  restorePromise = AsyncStorage.getItem(STORAGE_KEY)
    .then((raw) => {
      if (!raw || activeJob) {
        return;
      }

      const parsed = JSON.parse(raw) as Partial<OrderShowModelExportJob>;

      if (!parsed.draftId || !parsed.modelUrl || !parsed.signature || !parsed.requestId) {
        void AsyncStorage.removeItem(STORAGE_KEY);
        return;
      }

      setActiveJob({
        draftId: parsed.draftId,
        modelUrl: parsed.modelUrl,
        baseTextureUri: parsed.baseTextureUri,
        caseMaterialTextureUri: parsed.caseMaterialTextureUri,
        backgroundTextureUri: parsed.backgroundTextureUri,
        backgroundLayerOpacity: parsed.backgroundLayerOpacity,
        foregroundTextureUri: parsed.foregroundTextureUri,
        requestId: parsed.requestId,
        retryCount: Math.min(Math.max(Number(parsed.retryCount) || 0, 0), MAX_RETRY_COUNT),
        signature: parsed.signature,
        status: 'queued',
      });
    })
    .catch(() => undefined);

  return restorePromise;
}

export function enqueueOrderShowModelExport(source: OrderShowModelExportSource) {
  if (!source.modelUrl.trim()) {
    return;
  }

  const signature = createOrderShowModelSignature(source);

  if (activeJob?.draftId === source.draftId && activeJob.signature === signature) {
    return;
  }

  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }

  setActiveJob({
    ...source,
    requestId: `order-show-model-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    retryCount: 0,
    signature,
    status: 'queued',
  });
}

export function markOrderShowModelExporting(requestId: string) {
  if (!activeJob || activeJob.requestId !== requestId || activeJob.status !== 'queued') {
    return;
  }

  setActiveJob({ ...activeJob, status: 'exporting' });
}

export function markOrderShowModelUploading(requestId: string) {
  if (!activeJob || activeJob.requestId !== requestId || activeJob.status !== 'exporting') {
    return;
  }

  setActiveJob({ ...activeJob, status: 'uploading' });
}

export async function completeOrderShowModelExport(requestId: string, showModelUri: string) {
  const job = activeJob;

  if (!job || job.requestId !== requestId) {
    return;
  }

  const draft = await loadDiyDraft(job.draftId);

  if (draft && createOrderShowModelSignature({
    modelUrl: draft.product.caseModelGlbUri ?? '',
    baseTextureUri: draft.product.caseBackImageUri ?? draft.product.caseBaseImageUri,
    caseMaterialTextureUri: draft.product.caseMaterialImageUri,
    backgroundTextureUri:
      draft.product.craftMode === 'dual'
        ? draft.printImg1RemoteUri ?? draft.summary.printImg1RemoteUri ?? draft.printImg1Uri ?? draft.summary.printImg1Uri
        : undefined,
    backgroundLayerOpacity: 1,
    foregroundTextureUri:
      draft.product.craftMode === 'dual'
        ? draft.printImg2RemoteUri ?? draft.summary.printImg2RemoteUri ?? draft.printImg2Uri ?? draft.summary.printImg2Uri
        : draft.printImg1RemoteUri ?? draft.summary.printImg1RemoteUri ?? draft.printImg1Uri ?? draft.summary.printImg1Uri,
  }) === job.signature) {
    await saveDiyDraft({
      ...draft,
      showModelUri,
      showModelSignature: job.signature,
      updatedAt: new Date().toISOString(),
    });
  }

  if (activeJob?.requestId === requestId) {
    setActiveJob(null);
  }
}

export function failOrderShowModelExport(requestId: string) {
  const job = activeJob;

  if (!job || job.requestId !== requestId) {
    return;
  }

  if (job.retryCount >= MAX_RETRY_COUNT) {
    setActiveJob(null);
    return;
  }

  const retryCount = job.retryCount + 1;
  setActiveJob({ ...job, retryCount, status: 'retry-waiting' });
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (!activeJob || activeJob.requestId !== requestId) {
      return;
    }

    setActiveJob({
      ...activeJob,
      requestId: `order-show-model-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      status: 'queued',
    });
  }, Math.min(1000 * 2 ** retryCount, 16000));
}

export { EXPORT_TIMEOUT_MS };
