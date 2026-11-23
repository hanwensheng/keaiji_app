import { useSyncExternalStore } from 'react';

import { getAccessToken } from '@/api';
import { MaterialCopyrightGate } from '@/components/diy-editor/material-copyright-gate';
import { getDiyDraftSessionVersion, isDiyDraftSessionReady, subscribeToDiyDraftSession } from '@/features/diy/draft';
import { DiyEditorWorkspace } from './workspace';

/** 当前路由入口统一确认版权；编辑状态、加载和保存仍由工作区唯一持有。 */
export function DiyEditorScreen() {
  const version = useSyncExternalStore(subscribeToDiyDraftSession, getDiyDraftSessionVersion);
  if (!isDiyDraftSessionReady()) return null;

  // 游客沿用总览及原有操作登录门禁，登录成功后先确认版权再挂载工作区。
  if (!getAccessToken()) return <DiyEditorWorkspace key={version} />;

  return (
    <MaterialCopyrightGate key={version}>
      <DiyEditorWorkspace />
    </MaterialCopyrightGate>
  );
}
