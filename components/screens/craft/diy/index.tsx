import { DiyEditorWorkspace } from './workspace';

/** DIY 页面入口只负责挂载工作区；编辑状态、加载和保存由工作区唯一持有。 */
export function DiyEditorScreen() {
  return <DiyEditorWorkspace />;
}
