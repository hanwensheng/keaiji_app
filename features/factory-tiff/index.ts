import { Asset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';
import { useCallback, useEffect, useRef, useState } from 'react';

import { debugLog } from '@/api';
import { loadDiyDraft, saveDiyDraft } from '@/features/diy-editor/repository';
import type { DiyDraft } from '@/features/diy-editor/types';

import { generateFactoryTiffNative, isFactoryTiffNativeAvailable } from './native';
import { resolveFactoryTiffTemplate } from './templates';
import type { FactoryTiffJobState, FactoryTiffStatus } from './types';

export type { FactoryTiffJobState, FactoryTiffStatus } from './types';

const inFlightJobs = new Map<string, Promise<FactoryTiffJobState>>();

function describeUri(uri?: string) {
  if (!uri) {
    return { exists: false };
  }

  return {
    exists: true,
    scheme: uri.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/)?.[1] ?? 'path',
    length: uri.length,
    preview: uri.length > 160 ? `${uri.slice(0, 160)}...` : uri,
  };
}

function createIdleState(): FactoryTiffJobState {
  return {
    status: 'idle',
  };
}

function readFactoryTiffState(draft: DiyDraft | null): FactoryTiffJobState {
  if (!draft) {
    return createIdleState();
  }

  return {
    status: draft.factoryTifStatus ?? (draft.factoryTifUri ? 'ready' : 'idle'),
    uri: draft.factoryTifUri,
    error: draft.factoryTifError,
  };
}

async function updateDraftFactoryTiffState(
  draftId: string,
  patch: {
    factoryTifUri?: string;
    factoryTifStatus: FactoryTiffStatus;
    factoryTifGeneratedAt?: string;
    factoryTifTemplateKey?: string;
    factoryTifError?: string;
  }
) {
  const draft = await loadDiyDraft(draftId);

  if (!draft) {
    return null;
  }

  const nextDraft: DiyDraft = {
    ...draft,
    ...patch,
    factoryTifError: patch.factoryTifError,
    updatedAt: new Date().toISOString(),
  };

  return saveDiyDraft(nextDraft);
}

async function resolveAssetUri(assetModule: number) {
  const asset = Asset.fromModule(assetModule);
  await asset.downloadAsync();

  if (!asset.localUri && !asset.uri) {
    throw new Error('工厂 TIFF 模板资源加载失败。');
  }

  return asset.localUri ?? asset.uri;
}

function createOutputUri(draftId: string, templateKey: string) {
  const safeDraftId = draftId.replace(/[^a-zA-Z0-9_-]/g, '-');
  const file = new File(Paths.cache, 'factory-tiff', `${safeDraftId}-${templateKey}.tif`);
  const parent = file.parentDirectory;

  if (parent && !parent.exists) {
    parent.create({ intermediates: true, idempotent: true });
  }

  return file.uri;
}

function resolveRequiredPrintImages(draft: DiyDraft) {
  const craftMode = draft.product.craftMode === 'dual' ? 'dual' : 'single';
  const printImg1Uri = draft.printImg1Uri ?? draft.summary.printImg1Uri;
  const printImg2Uri = draft.printImg2Uri ?? draft.summary.printImg2Uri;

  if (!printImg1Uri) {
    throw new Error('未找到有效的印刷图，请返回 DIY 编辑器重新提交制作。');
  }

  if (craftMode === 'dual' && !printImg2Uri) {
    throw new Error('双层工艺需要同时生成背景图和前景图，请返回 DIY 编辑器重新提交制作。');
  }

  return {
    craftMode,
    printImg1Uri,
    printImg2Uri,
  };
}

function isFactoryTiffReusable(draft: DiyDraft, templateKey: string) {
  return (
    draft.factoryTifStatus === 'ready' &&
    Boolean(draft.factoryTifUri) &&
    draft.factoryTifTemplateKey === templateKey
  );
}

async function runFactoryTiffJob(draftId: string): Promise<FactoryTiffJobState> {
  const template = resolveFactoryTiffTemplate();
  const draft = await loadDiyDraft(draftId);

  if (!draft) {
    return {
      status: 'failed',
      error: '未找到当前设计草稿，请返回重新提交制作。',
    };
  }

  if (isFactoryTiffReusable(draft, template.key)) {
    return {
      status: 'ready',
      uri: draft.factoryTifUri,
    };
  }

  await updateDraftFactoryTiffState(draftId, {
    factoryTifStatus: 'generating',
    factoryTifTemplateKey: template.key,
    factoryTifError: undefined,
  });

  try {
    if (!isFactoryTiffNativeAvailable()) {
      throw new Error('当前安装包暂不支持工厂 TIFF 合成，请重新安装最新开发包。');
    }

    const { craftMode, printImg1Uri, printImg2Uri } = resolveRequiredPrintImages(draft);
    const baseImageUri = await resolveAssetUri(template.baseImageAsset);
    const guideImageUri = await resolveAssetUri(template.guideImageAsset);
    const outputUri = createOutputUri(draftId, template.key);
    debugLog('factory-tiff', 'start android/native generation', {
      draftId,
      craftMode,
      templateKey: template.key,
      width: template.width,
      height: template.height,
      dpi: template.dpi,
      baseImageUri: describeUri(baseImageUri),
      guideImageUri: describeUri(guideImageUri),
      printImg1Uri: describeUri(printImg1Uri),
      printImg2Uri: describeUri(printImg2Uri),
      outputUri: describeUri(outputUri),
    });
    const result = await generateFactoryTiffNative({
      baseImageUri,
      guideImageUri,
      foregroundImageUri: craftMode === 'dual' ? printImg2Uri! : printImg1Uri,
      backgroundImageUri: craftMode === 'dual' ? printImg1Uri : undefined,
      outputUri,
      width: template.width,
      height: template.height,
      dpi: template.dpi,
      foregroundBounds: craftMode === 'dual' ? template.foregroundLayerBounds : template.singleLayerBounds,
      backgroundBounds: craftMode === 'dual' ? template.backgroundLayerBounds : undefined,
    });

    await updateDraftFactoryTiffState(draftId, {
      factoryTifUri: result.uri,
      factoryTifStatus: 'ready',
      factoryTifGeneratedAt: new Date().toISOString(),
      factoryTifTemplateKey: template.key,
      factoryTifError: undefined,
    });

    return {
      status: 'ready',
      uri: result.uri,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : '工厂 TIFF 合成失败。';
    debugLog('factory-tiff', 'generation failed', {
      draftId,
      message,
      error,
    }, 'error');

    await updateDraftFactoryTiffState(draftId, {
      factoryTifStatus: 'failed',
      factoryTifTemplateKey: template.key,
      factoryTifError: message,
    });

    return {
      status: 'failed',
      error: message,
    };
  }
}

export async function ensureFactoryTiffForDraft(draftId: string) {
  const existingJob = inFlightJobs.get(draftId);

  if (existingJob) {
    return existingJob;
  }

  const job = runFactoryTiffJob(draftId).finally(() => {
    inFlightJobs.delete(draftId);
  });

  inFlightJobs.set(draftId, job);
  return job;
}

export async function getFactoryTiffStateForDraft(draftId: string) {
  const activeJob = inFlightJobs.get(draftId);

  if (activeJob) {
    const draft = await loadDiyDraft(draftId);
    return {
      ...readFactoryTiffState(draft),
      status: 'generating' as const,
    };
  }

  return readFactoryTiffState(await loadDiyDraft(draftId));
}

export function useFactoryTiffForDraft(draftId?: string): FactoryTiffJobState & { retry: () => void } {
  const [state, setState] = useState<FactoryTiffJobState>(createIdleState);
  const runIdRef = useRef(0);

  const startJob = useCallback(() => {
    if (!draftId) {
      setState(createIdleState());
      return;
    }

    const runId = runIdRef.current + 1;
    runIdRef.current = runId;
    setState((current) => ({
      status: current.status === 'ready' && current.uri ? 'ready' : 'generating',
      uri: current.uri,
      error: undefined,
    }));

    void ensureFactoryTiffForDraft(draftId).then((nextState) => {
      if (runIdRef.current === runId) {
        setState(nextState);
      }
    });
  }, [draftId]);

  useEffect(() => {
    if (!draftId) {
      setState(createIdleState());
      return;
    }

    let active = true;

    void getFactoryTiffStateForDraft(draftId).then((nextState) => {
      if (!active) {
        return;
      }

      setState(nextState);

      if (nextState.status !== 'ready' || !nextState.uri) {
        startJob();
      }
    });

    return () => {
      active = false;
      runIdRef.current += 1;
    };
  }, [draftId, startJob]);

  return {
    ...state,
    retry: startJob,
  };
}
