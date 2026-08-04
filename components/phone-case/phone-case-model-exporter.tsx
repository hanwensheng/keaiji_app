import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { writeBase64File } from '@/utils/file-system';

import { PhoneCaseModelViewer } from './phone-case-model-viewer';

export function PhoneCaseModelExporter({
  requestId,
  modelUrl,
  baseTextureUri,
  caseMaterialTextureUri,
  backgroundTextureUri,
  backgroundLayerOpacity,
  foregroundTextureUri,
  outputDirectory,
  outputFileName,
  onComplete,
  onError,
}: {
  requestId?: string | null;
  modelUrl?: string;
  baseTextureUri?: string;
  caseMaterialTextureUri?: string;
  backgroundTextureUri?: string;
  backgroundLayerOpacity?: number;
  foregroundTextureUri?: string;
  outputDirectory?: string;
  outputFileName?: string;
  onComplete: (requestId: string, uri: string) => void;
  onError: (requestId: string, error: Error) => void;
}) {
  const chunksRef = useRef<string[]>([]);
  const completedRequestRef = useRef<string | null>(null);

  useEffect(() => {
    chunksRef.current = [];
    completedRequestRef.current = null;
  }, [requestId]);

  if (!requestId || !modelUrl?.trim()) {
    return null;
  }

  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: 2, height: 2, opacity: 0.01, left: -4, top: -4 }}>
      <PhoneCaseModelViewer
        modelUrl={modelUrl}
        baseTextureUri={baseTextureUri}
        caseMaterialTextureUri={caseMaterialTextureUri}
        backgroundTextureUri={backgroundTextureUri}
        backgroundLayerOpacity={backgroundLayerOpacity}
        foregroundTextureUri={foregroundTextureUri}
        backgroundColor="transparent"
        presentationMode="transparent"
        renderQuality="balanced"
        modelCacheStrategy="cache-first"
        exportGlbRequestId={requestId}
        onExportGlbEvent={(event) => {
          if (!requestId || event.requestId !== requestId || completedRequestRef.current === requestId) {
            return;
          }

          if (event.type === 'start') {
            chunksRef.current = [];
            return;
          }

          if (event.type === 'chunk') {
            if (typeof event.chunkIndex !== 'number' || !event.base64) {
              onError(requestId, new Error('模型导出数据不完整。'));
              completedRequestRef.current = requestId;
              return;
            }

            chunksRef.current[event.chunkIndex] = event.base64;
            return;
          }

          if (event.type === 'error') {
            completedRequestRef.current = requestId;
            onError(requestId, new Error(event.message || '模型导出失败。'));
            return;
          }

          if (event.type === 'complete') {
            const chunkCount = event.chunkCount ?? 0;
            const base64 = chunksRef.current.slice(0, chunkCount).join('');

            if (!chunkCount || !base64 || chunksRef.current.filter(Boolean).length !== chunkCount) {
              completedRequestRef.current = requestId;
              onError(requestId, new Error('模型导出数据不完整。'));
              return;
            }

            completedRequestRef.current = requestId;
            void writeBase64File({
              base64,
              directory: outputDirectory ?? 'temporary-models',
              fileName: outputFileName ?? `${requestId.replace(/[^a-zA-Z0-9_-]/g, '-')}.glb`,
            })
              .then((uri) => onComplete(requestId, uri))
              .catch((error) => onError(requestId, error instanceof Error ? error : new Error('写入模型文件失败。')));
          }
        }}
        style={{ width: 2, height: 2 }}
      />
    </View>
  );
}
