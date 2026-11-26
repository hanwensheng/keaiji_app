import type { ReactNode } from 'react';
import type { DiyDraft, DiySceneKey } from '@/features/diy/document/types';
import type { PreparedSelectedImageCutout } from '@/features/diy/draft';
import type { useDiyWorkspaceLogic } from './index.logic';

/** 工作区沿用旧版工艺模式，页面不创建第二份领域状态。 */
/** mode 仅由旧路由显式传入；正式 DIY 入口由工作区加载的草稿决定。 */
export type DiyEditorWorkspaceProps = { mode?: 'single' | 'dual' };

/** 精修高亮仍由工作区持有，各操作 Hook 只请求切换，不复制页面状态。 */
export type FineEditorTool = 'scale' | 'rotate' | 'cutout' | 'outline' | 'text';

export type SelectedImageCutoutState = {
  status: "ready" | "processing" | "success" | "failure";
  sourceUri: string;
  resultUri?: string;
  message?: string;
  preparedCutout?: PreparedSelectedImageCutout;
};

export type DiyEditorOverviewProps = {
  fontsReady: boolean;
  draft: DiyDraft;
  mode: 'single' | 'dual';
  assetUriMap: Record<string, string>;
  submitting: boolean;
  previewing: boolean;
  onBack: () => void;
  onSelectScene: (scene: DiySceneKey) => void;
  onEdit: () => void;
  onUpload: (source: 'camera' | 'library') => void;
  onPreview: () => void;
  /** 切换机型颜色变体(modelImgList)，仅在设计内容为空时可用。 */
  onSwitchColorVariant?: (variantId: string) => void;
  onNext: () => void;
  onSubmit: () => void;
};

/** 暂时完整保留原编排结果，后续按 S3–S6 收窄各操作边界。 */
export type DiyWorkspaceViewModel = ReturnType<typeof useDiyWorkspaceLogic>;

export type FineEditorHeaderProps = Pick<DiyWorkspaceViewModel,
  'insets' | 'scaleSize' | 'isDualMode' | 'fineEditorConfirming' | 'previewing' |
  'hasPreviewBackground' | 'handleConfirmFineEditor' | 'handleOpenPreview'
> & { draft: DiyDraft };

export type FineEditorViewportProps = Pick<DiyWorkspaceViewModel,
  'contentWidth' | 'setEditorViewportHeight'
> & { children: ReactNode };
