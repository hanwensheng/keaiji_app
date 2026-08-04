import { useEffect, useRef } from 'react';

import { PhoneCaseModelExporter } from '@/components/phone-case';
import {
  completeDiyShowModelExport,
  DIY_SHOW_MODEL_EXPORT_TIMEOUT_MS,
  failDiyShowModelExport,
  markDiyShowModelExporting,
  restoreDiyShowModelExportJob,
  useDiyShowModelExportJob,
} from '@/features/diy-editor/show-model-export';
import { deleteFileIfExists } from '@/utils/file-system';

export function OrderShowModelExportManager() {
  const job = useDiyShowModelExportJob();
  const jobRef = useRef(job);

  useEffect(() => {
    jobRef.current = job;
  }, [job]);

  useEffect(() => {
    void restoreDiyShowModelExportJob();
  }, []);

  useEffect(() => {
    if (job?.status === 'queued') {
      markDiyShowModelExporting(job.requestId);
    }
  }, [job]);

  useEffect(() => {
    if (!job || job.status !== 'exporting') {
      return;
    }

    const timeout = setTimeout(() => failDiyShowModelExport(job.requestId), DIY_SHOW_MODEL_EXPORT_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [job]);

  // Retry stages do not need a renderer. Unmount it immediately after the GLB bytes
  // are produced so a hidden Three.js WebView cannot consume GPU/CPU time.
  if (!job || job.status !== 'exporting') {
    return null;
  }

  return (
    <PhoneCaseModelExporter
      requestId={job.requestId}
      modelUrl={job.modelUrl}
      baseTextureUri={job.baseTextureUri}
      caseMaterialTextureUri={job.caseMaterialTextureUri}
      backgroundTextureUri={job.backgroundTextureUri}
      backgroundLayerOpacity={job.backgroundLayerOpacity}
      foregroundTextureUri={job.foregroundTextureUri}
      outputDirectory={`diy-drafts/${job.draftId.replace(/[^a-zA-Z0-9_-]/g, '-')}`}
      // Each export uses its own file. A stale WebView callback must never be
      // able to delete the result created by a newer save of the same draft.
      outputFileName={`${job.requestId.replace(/[^a-zA-Z0-9_-]/g, '-')}.glb`}
      onComplete={(requestId, uri) => {
        const currentJob = jobRef.current;

        if (!currentJob || currentJob.requestId !== requestId) {
          deleteFileIfExists(uri);
          return;
        }

        void completeDiyShowModelExport(requestId, uri).catch(() => {
          deleteFileIfExists(uri);
          failDiyShowModelExport(requestId);
        });
      }}
      onError={(requestId) => {
        failDiyShowModelExport(requestId);
      }}
    />
  );
}
