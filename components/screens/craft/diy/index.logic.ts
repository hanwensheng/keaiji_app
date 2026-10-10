import { useLocalSearchParams } from 'expo-router';

import { useDiyEditor } from '@/features/diy-editor/use-diy-editor';
import { pickFirstParam } from '@/utils/route-params';

import type { DiyEditorEntryState, DiyEditorRouteParams } from './index.type';

/** 解析入口参数并加载工艺模式；本阶段保留旧领域 Hook 的加载语义。 */
export function useDiyEditorEntryLogic(): DiyEditorEntryState {
  const params = useLocalSearchParams<DiyEditorRouteParams>();
  const { draft, isLoading } = useDiyEditor({
    draftId: pickFirstParam(params.draftId) || undefined,
    modelName: pickFirstParam(params.model)?.trim() || undefined,
    brandName: pickFirstParam(params.brand)?.trim() || undefined,
  });

  return {
    isLoading: isLoading || !draft,
    mode: draft?.product.craftMode === 'dual' ? 'dual' : 'single',
  };
}
