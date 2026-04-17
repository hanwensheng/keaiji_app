import { ConfirmDialogModal } from '@/components/ui/confirm-dialog-modal';

type DiyEditorSubmitConfirmModalProps = {
  visible: boolean;
  submitting?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/**
 * 提交设计前的确认弹窗。
 */
export function DiyEditorSubmitConfirmModal({
  visible,
  submitting = false,
  onCancel,
  onConfirm,
}: DiyEditorSubmitConfirmModalProps) {
  return (
    <ConfirmDialogModal
      visible={visible}
      title="提交确认"
      message="您确定完成了手机壳设计吗?"
      cancelLabel="继续编辑"
      confirmLabel="完成"
      loading={submitting}
      loadingLabel="完成中..."
      dismissible={!submitting}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
