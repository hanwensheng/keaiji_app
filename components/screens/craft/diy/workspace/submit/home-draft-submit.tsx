import { useCallback, useEffect, useState } from 'react';
import { BackHandler } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDiyEditor } from '@/features/diy/editor/use-diy-editor';
import { useDesignScale } from '@/hooks/use-design-scale';
import { DiyBusyOverlay } from '@/components/diy-editor/diy-busy-overlay';
import { ConfirmDialogModal } from '@/components/ui/confirm-dialog-modal';
import { showGlobalToast } from '@/components/ui/toast-service';
import { DIY_CANVAS_HEIGHT } from '@/features/diy/document/constants';
import { WorkspaceExportCanvas } from '../components/workspace-export-canvas';
import { useDiyExport } from '../export/use-diy-export';
import { useWorkspaceFonts } from '../text/use-workspace-fonts';
import { useWorkspaceSubmit } from './use-workspace-submit';

/** 首页只挂载提交事务和离屏画布，复用总览的校验、导出与反馈。 */
export function HomeDraftSubmit({ draftId, onSubmitted, onClose }: {
  draftId: string;
  onSubmitted: (draftId: string) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
  const { draft, isLoading, errorMessage, getCurrentDraft, submitDraft, closeTool } = useDiyEditor({ draftId });
  const fontsReady = useWorkspaceFonts(draft);
  const isDualMode = draft?.product.craftMode === 'dual';
  const exports = useDiyExport({ getCurrentDraft, isDualMode });
  const [submitting, setSubmitting] = useState(false);
  const closeAllEditorPopups = useCallback(() => closeTool(), [closeTool]);
  const submit = useWorkspaceSubmit({
    router, draft, getCurrentDraft, submitDraft, closeAllEditorPopups,
    captureOrderPrintImagesForSubmit: exports.captureOrderPrintImagesForSubmit,
    mode: isDualMode ? 'dual' : 'single', isDualMode,
    hasEditableContent: Boolean(draft && Object.values(draft.scenes)
      .some(scene => scene.elements.some(element => element.visible))),
    leaving: false, submitting, setSubmitting,
    autoSubmitDraftId: !isLoading && fontsReady ? draftId : undefined,
    onSubmitted, onFailure: onClose,
  });
  useEffect(() => {
    if (!isLoading && (!draft || errorMessage)) {
      showGlobalToast('设计加载失败，请稍后重试');
      onClose();
    }
  }, [draft, errorMessage, isLoading, onClose]);
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, []);

  const label = ({ prepare: '正在准备设计', check: '正在检查制作文件',
    background: '正在生成高清背景图', foreground: '正在生成高清前景图', save: '正在保存设计' })[submit.submitExportStage];
  return <>
    <WorkspaceExportCanvas {...exports} scaleSize={scaleSize} scaleEditorSize={scaleSize}
      canvasDisplayScale={1.06} canvasRenderHeight={scaleSize(DIY_CANVAS_HEIGHT) * 1.06} insets={insets} />
    <DiyBusyOverlay visible={!submit.missingScene} label={label} />
    <ConfirmDialogModal visible={submit.missingScene !== null}
      title={(submit.missingScene === 'background' ? '背景图' : '前景图') + '缺失'}
      message={'您还没有上传' + (submit.missingScene === 'background' ? '背景图' : '前景图') + '，确定以纯透明制作吗？'}
      cancelLabel="取消" confirmLabel="确认" loading={submitting}
      onCancel={onClose} onConfirm={() => void submit.handleSubmit()} />
  </>;
}
