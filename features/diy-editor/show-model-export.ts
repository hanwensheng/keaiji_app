import AsyncStorage from '@react-native-async-storage/async-storage';
import { File } from 'expo-file-system';
import { useSyncExternalStore } from 'react';

import { deleteFileIfExists, IS_WEB } from '@/utils/file-system';

import { loadDiyDraft, saveDiyDraft } from './repository';
import type { DiyDraft } from './types';

export type DiyShowModelExportSource = {
  draftId: string;
  modelUrl: string;
  baseTextureUri?: string;
  caseMaterialTextureUri?: string;
  backgroundTextureUri?: string;
  backgroundLayerOpacity?: number;
  foregroundTextureUri?: string;
};

type DiyShowModelExportJob = DiyShowModelExportSource & {
  requestId: string;
  retryCount: number;
  signature: string;
  status: 'queued' | 'exporting' | 'retry-waiting';
};

type PersistedJobQueue = {
  activeJob?: Partial<DiyShowModelExportJob> | null;
  queuedJobs?: Partial<DiyShowModelExportJob>[];
};

const MAX_RETRY_COUNT = 5;
export const DIY_SHOW_MODEL_EXPORT_TIMEOUT_MS = 90000;
const STORAGE_KEY = 'diy.show-model-export-job.v2';
const listeners = new Set<() => void>();
let activeJob: DiyShowModelExportJob | null = null;
let queuedJobs: DiyShowModelExportJob[] = [];
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let restorePromise: Promise<void> | null = null;

export function createDiyShowModelExportSignature(source: Omit<DiyShowModelExportSource, 'draftId'>) {
  return [
    source.modelUrl,
    source.baseTextureUri ?? '',
    source.caseMaterialTextureUri ?? '',
    source.backgroundTextureUri ?? '',
    source.backgroundLayerOpacity ?? 1,
    source.foregroundTextureUri ?? '',
  ].join('|');
}

export function getDiyShowModelExportSource(draft: DiyDraft): DiyShowModelExportSource | null {
  const modelUrl = draft.product.caseModelGlbUri?.trim();
  const isDualLayer = draft.product.craftMode === 'dual';
  const printImg1Uri = draft.printImg1Uri ?? draft.summary.printImg1Uri;
  const printImg2Uri = draft.printImg2Uri ?? draft.summary.printImg2Uri;

  if (!modelUrl || !printImg1Uri || (isDualLayer && !printImg2Uri)) {
    return null;
  }

  return {
    draftId: draft.draftId,
    modelUrl,
    baseTextureUri: draft.product.caseBackImageUri ?? draft.product.caseBaseImageUri,
    caseMaterialTextureUri: draft.product.caseMaterialImageUri,
    backgroundTextureUri: isDualLayer ? printImg1Uri : undefined,
    backgroundLayerOpacity: 1,
    foregroundTextureUri: isDualLayer ? printImg2Uri : printImg1Uri,
  };
}

function isLocalFileReady(uri?: string) {
  if (!uri) {
    return false;
  }

  if (IS_WEB || uri.startsWith('data:')) {
    return true;
  }

  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}

export function resolveDiyShowModelLocalUri(draft: DiyDraft) {
  const source = getDiyShowModelExportSource(draft);

  if (!source || draft.showModelLocalSignature !== createDiyShowModelExportSignature(source)) {
    return undefined;
  }

  return isLocalFileReady(draft.showModelLocalUri) ? draft.showModelLocalUri : undefined;
}

export function resolveDiyShowModelRemoteUri(draft: DiyDraft) {
  const source = getDiyShowModelExportSource(draft);

  return source && draft.showModelSignature === createDiyShowModelExportSignature(source)
    ? draft.showModelUri
    : undefined;
}

function emit() {
  listeners.forEach((listener) => listener());
}

function persistJob() {
  if (!activeJob && queuedJobs.length === 0) {
    return AsyncStorage.removeItem(STORAGE_KEY);
  }

  return AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      activeJob: activeJob ? { ...activeJob, status: 'queued' } : null,
      queuedJobs: queuedJobs.map((job) => ({ ...job, status: 'queued' })),
    })
  );
}

function setActiveJob(nextJob: DiyShowModelExportJob | null) {
  activeJob = nextJob;
  void persistJob().catch(() => undefined);
  emit();
}

function queueJob(nextJob: DiyShowModelExportJob) {
  queuedJobs = [...queuedJobs.filter((job) => job.draftId !== nextJob.draftId), nextJob];
  void persistJob().catch(() => undefined);
  emit();
}

function promoteQueuedJob() {
  const nextJob = queuedJobs[0] ?? null;
  queuedJobs = queuedJobs.slice(1);
  setActiveJob(nextJob ? { ...nextJob, status: 'queued' } : null);
}

function parsePersistedJob(value: Partial<DiyShowModelExportJob>): DiyShowModelExportJob | null {
  if (!value.draftId || !value.modelUrl || !value.signature || !value.requestId) {
    return null;
  }

  return {
    draftId: value.draftId,
    modelUrl: value.modelUrl,
    baseTextureUri: value.baseTextureUri,
    caseMaterialTextureUri: value.caseMaterialTextureUri,
    backgroundTextureUri: value.backgroundTextureUri,
    backgroundLayerOpacity: value.backgroundLayerOpacity,
    foregroundTextureUri: value.foregroundTextureUri,
    requestId: value.requestId,
    retryCount: Math.min(Math.max(Number(value.retryCount) || 0, 0), MAX_RETRY_COUNT),
    signature: value.signature,
    status: 'queued',
  };
}

function getSnapshot() {
  return activeJob;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDiyShowModelExportJob() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function restoreDiyShowModelExportJob() {
  if (restorePromise) {
    return restorePromise;
  }

  restorePromise = AsyncStorage.getItem(STORAGE_KEY)
    .then((raw) => {
      if (!raw || activeJob) {
        return;
      }

      const parsed = JSON.parse(raw) as Partial<DiyShowModelExportJob> | PersistedJobQueue;
      const isQueueStorage = 'activeJob' in parsed || 'queuedJobs' in parsed;
      const queueStorage = isQueueStorage ? (parsed as PersistedJobQueue) : null;
      const persistedActive = queueStorage ? queueStorage.activeJob : (parsed as Partial<DiyShowModelExportJob>);
      const restoredActive = persistedActive ? parsePersistedJob(persistedActive) : null;
      const restoredQueue =
        queueStorage && Array.isArray(queueStorage.queuedJobs)
          ? queueStorage.queuedJobs
              .map((job) => parsePersistedJob(job))
              .filter((job): job is DiyShowModelExportJob => Boolean(job))
          : [];

      if (!restoredActive && restoredQueue.length === 0) {
        void AsyncStorage.removeItem(STORAGE_KEY);
        return;
      }

      queuedJobs = restoredQueue;
      if (restoredActive) {
        setActiveJob(restoredActive);
      } else {
        promoteQueuedJob();
      }
    })
    .catch(() => undefined);

  return restorePromise;
}

export function enqueueDiyShowModelExportForDraft(draft: DiyDraft) {
  const source = getDiyShowModelExportSource(draft);

  if (!source || resolveDiyShowModelLocalUri(draft)) {
    return;
  }

  const signature = createDiyShowModelExportSignature(source);

  if (activeJob?.draftId === source.draftId && activeJob.signature === signature) {
    return;
  }

  if (queuedJobs.some((job) => job.draftId === source.draftId && job.signature === signature)) {
    return;
  }

  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }

  const nextJob: DiyShowModelExportJob = {
    ...source,
    requestId: `diy-show-model-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    retryCount: 0,
    signature,
    status: 'queued',
  };

  if (activeJob && activeJob.draftId !== source.draftId) {
    queueJob(nextJob);
    return;
  }

  setActiveJob(nextJob);
}

export function markDiyShowModelExporting(requestId: string) {
  if (!activeJob || activeJob.requestId !== requestId || activeJob.status !== 'queued') {
    return;
  }

  setActiveJob({ ...activeJob, status: 'exporting' });
}

export async function completeDiyShowModelExport(requestId: string, showModelLocalUri: string) {
  const job = activeJob;

  if (!job || job.requestId !== requestId) {
    return;
  }

  const draft = await loadDiyDraft(job.draftId);
  const source = draft ? getDiyShowModelExportSource(draft) : null;

  if (draft && source && createDiyShowModelExportSignature(source) === job.signature) {
    if (draft.showModelLocalUri && draft.showModelLocalUri !== showModelLocalUri) {
      deleteFileIfExists(draft.showModelLocalUri);
    }

    await saveDiyDraft({
      ...draft,
      showModelLocalUri,
      showModelLocalSignature: job.signature,
      showModelUri: undefined,
      showModelSignature: undefined,
      updatedAt: new Date().toISOString(),
    });
  } else {
    // The design changed while the WebView was exporting. Do not leave an orphaned
    // GLB in the draft directory or let it be reused by a later order.
    deleteFileIfExists(showModelLocalUri);
  }

  if (activeJob?.requestId === requestId) {
    promoteQueuedJob();
  }
}

export function failDiyShowModelExport(requestId: string) {
  const job = activeJob;

  if (!job || job.requestId !== requestId) {
    return;
  }

  if (job.retryCount >= MAX_RETRY_COUNT) {
    promoteQueuedJob();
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
      requestId: `diy-show-model-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      status: 'queued',
    });
  }, Math.min(1000 * 2 ** retryCount, 16000));
}
