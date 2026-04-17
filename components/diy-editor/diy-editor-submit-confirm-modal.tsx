import { ConfirmActionSheet } from '@/components/ui/confirm-action-sheet';

type DiyEditorSubmitConfirmModalProps = {
  visible: boolean;
  submitting?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/**
 * 提交设计前的确认半屏弹层。
 */
export function DiyEditorSubmitConfirmModal({
  visible,
  submitting = false,
  onCancel,
  onConfirm,
}: DiyEditorSubmitConfirmModalProps) {
  return (
    <ConfirmActionSheet
      visible={visible}
      title="提交确认"
      description="您确定完成了手机壳设计吗?"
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
