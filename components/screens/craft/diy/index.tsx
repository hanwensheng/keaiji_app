import { DiyEditorWorkspace } from '../diy-editor-workspace';

import { EditorLoading } from './components/editor-loading';
import { useDiyEditorEntryLogic } from './index.logic';

/** DIY 页面入口；工作区在后续按功能迁移，当前保留旧版 UI 与操作。 */
export function DiyEditorScreen() {
  const { isLoading, mode } = useDiyEditorEntryLogic();

  if (isLoading) {
    return <EditorLoading />;
  }

  return <DiyEditorWorkspace mode={mode} />;
}
