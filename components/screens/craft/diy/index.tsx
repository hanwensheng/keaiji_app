import { DiyEditorWorkspace } from './workspace';

import { EditorLoading } from './components/editor-loading';
import { useDiyEditorEntryLogic } from './index.logic';

/** DIY 页面入口；使用新工作区与 features/diy 领域，画布保持现有实现。 */
export function DiyEditorScreen() {
  const { isLoading, mode } = useDiyEditorEntryLogic();

  if (isLoading) {
    return <EditorLoading />;
  }

  return <DiyEditorWorkspace mode={mode} />;
}
