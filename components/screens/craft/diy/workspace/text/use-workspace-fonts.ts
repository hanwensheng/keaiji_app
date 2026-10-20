import { useEffect, useState } from 'react';
import { debugLog } from '@/api/debug-log';
import type { DiyDraft } from '@/features/diy/document/types';
import { restoreCachedDiyFont } from '../index.api';

/** 恢复草稿字体。位置/颜色/选中变化不改变字体集合，避免每次编辑重复恢复与刷新。
 * 使用新领域字体缓存；草稿切换重试，卸载或集合变化后忽略旧异步结果。
 */
export function useWorkspaceFonts(draft: DiyDraft | null | undefined) {
  const [readyKey, setReadyKey] = useState<string>();
  const familiesKey = JSON.stringify([...new Set(Object.values(draft?.scenes ?? {})
    .flatMap((scene) => scene.elements)
    .flatMap((element) => element.type === 'text' && element.fontFamily ? [element.fontFamily] : []))].sort());
  const requestKey = `${draft?.draftId}:${familiesKey}`;
  useEffect(() => {
    const families: string[] = JSON.parse(familiesKey);
    if (!families.length) return;
    let active = true;
    const startedAt = Date.now();
    void Promise.all(families.map((family) => restoreCachedDiyFont(family).catch(() => undefined)))
      .then(() => {
        debugLog('DIY画布', '字体恢复完成', {
          durationMs: Date.now() - startedAt, count: families.length, active,
        });
        if (active) setReadyKey(requestKey);
      });
    return () => { active = false; };
  }, [familiesKey, requestKey]);
  return familiesKey === '[]' || readyKey === requestKey;
}
