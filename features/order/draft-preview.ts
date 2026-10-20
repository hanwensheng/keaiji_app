import type { DiyDraft } from '@/features/diy/document/types';
import { getReusablePrintExports } from '@/features/diy/export/snapshot';

/** 确认页只接收当前版本的完整制作组；旧缩略图/原素材/裸机均不能冒充设计合成图。 */
export function getDiyOrderPreviewUri(draft: DiyDraft, fileExists: (uri: string) => boolean) {
  return getReusablePrintExports(draft, fileExists)?.renderedPreviewUri;
}
