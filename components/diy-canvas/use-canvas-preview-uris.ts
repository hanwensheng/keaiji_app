import { useEffect, useState } from 'react';
import { debugLog } from '@/api';
import { getResolvedDiyCanvasPreviewUri, resolveDiyCanvasPreviewUri } from '@/features/diy/image/canvas-preview-cache';

/** 可见画布派生资源；内容签名忽略选中/变换，过期完成不回写。 */
export function useCanvasPreviewUris(uris: string[], enabled: boolean) {
  const [map, setMap] = useState<Record<string, string>>({});
  const signature = JSON.stringify(enabled ? [...new Set(uris)].sort() : []);
  useEffect(() => {
    let cancelled = false;
    const requested: string[] = JSON.parse(signature);
    const requestedSet = new Set(requested);
    // 新批次仍在准备时也要丢弃旧来源，避免再次加入时读取已经回收的临时文件。
    setMap(current => {
      const retained = Object.entries(current).filter(([uri]) => requestedSet.has(uri));
      return retained.length === Object.keys(current).length ? current : Object.fromEntries(retained);
    });
    if (!requested.length) return;
    void Promise.all(requested.map(async (uri) => {
      try { return { uri, preview: await resolveDiyCanvasPreviewUri(uri) }; }
      catch {
        // 保留可编辑的原图回退；失败不写草稿，下次会话可重试。
        debugLog('DIY画布', '画布预览准备失败，保留原图');
        return { uri, preview: uri };
      }
    })).then((results) => {
      if (cancelled) return;
      setMap((current) => {
        if (Object.keys(current).length === results.length &&
          results.every(({ uri, preview }) => current[uri] === preview)) return current;
        return Object.fromEntries(results.map(({ uri, preview }) => [uri, preview]));
      });
    });
    return () => { cancelled = true; };
  }, [signature]);
  // 共享缓存已完成时首帧即可读取，避免重入画布再次经历原图→预览替换。
  return Object.fromEntries(uris.flatMap((uri) => {
    const preview = map[uri] ?? getResolvedDiyCanvasPreviewUri(uri);
    return preview ? [[uri, preview]] : [];
  }));
}
