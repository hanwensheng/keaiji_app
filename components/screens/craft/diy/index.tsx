import { DiyEditorWorkspace } from './workspace';

import { EditorLoading } from './components/editor-loading';
import { useDiyEditorEntryLogic } from './index.logic';

/** DIY 页面入口；使用新工作区编排，继续复用旧领域与画布。 */
export function DiyEditorScreen() {
  const { isLoading, mode } = useDiyEditorEntryLogic();

  if (isLoading) {
    return <EditorLoading />;
  }

  return <DiyEditorWorkspace mode={mode} />;
}
