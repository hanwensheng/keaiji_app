import { useEffect, useRef } from 'react';

import { PhoneCaseModelExporter } from '@/components/phone-case';
import { uploadAssetToRemote } from '@/features/app-cache/upload-repository';
import {
  completeOrderShowModelExport,
  EXPORT_TIMEOUT_MS,
  failOrderShowModelExport,
  markOrderShowModelExporting,
  markOrderShowModelUploading,
  restoreOrderShowModelExportJob,
  useOrderShowModelExportJob,
} from '@/features/order/show-model-export';
import { deleteFileIfExists } from '@/utils/file-system';

export function OrderShowModelExportManager() {
  const job = useOrderShowModelExportJob();
  const jobRef = useRef(job);

  useEffect(() => {
    jobRef.current = job;
  }, [job]);

  useEffect(() => {
    void restoreOrderShowModelExportJob();
  }, []);

  useEffect(() => {
    if (job?.status === 'queued') {
      markOrderShowModelExporting(job.requestId);
    }
  }, [job]);

  useEffect(() => {
    if (!job || job.status !== 'exporting') {
      return;
    }

    const timeout = setTimeout(() => failOrderShowModelExport(job.requestId), EXPORT_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [job]);

  if (!job) {
    return null;
  }

  return (
    <PhoneCaseModelExporter
      requestId={job.status === 'exporting' ? job.requestId : null}
      modelUrl={job.modelUrl}
      baseTextureUri={job.baseTextureUri}
      caseMaterialTextureUri={job.caseMaterialTextureUri}
      backgroundTextureUri={job.backgroundTextureUri}
      backgroundLayerOpacity={job.backgroundLayerOpacity}
      foregroundTextureUri={job.foregroundTextureUri}
      onComplete={(requestId, uri) => {
        const currentJob = jobRef.current;

        if (!currentJob || currentJob.requestId !== requestId) {
          deleteFileIfExists(uri);
          return;
        }

        markOrderShowModelUploading(requestId);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), EXPORT_TIMEOUT_MS);

        void uploadAssetToRemote({
          uri,
          fileName: `order-show-model-${Date.now()}.glb`,
          contentType: 'model/gltf-binary',
          signal: controller.signal,
        })
          .then((result) => completeOrderShowModelExport(requestId, result.showUrl))
          .catch(() => failOrderShowModelExport(requestId))
          .finally(() => {
            clearTimeout(timeout);
            deleteFileIfExists(uri);
          });
      }}
      onError={(requestId) => {
        failOrderShowModelExport(requestId);
      }}
    />
  );
}
