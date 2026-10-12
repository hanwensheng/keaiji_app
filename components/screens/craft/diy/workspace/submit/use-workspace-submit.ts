import { useCallback, useEffect, useRef, useState } from 'react';
import type { useRouter } from 'expo-router';
import { debugLog } from '@/api';
import type { useDiyEditor } from '@/features/diy-editor/use-diy-editor';
import { showGlobalToast } from '@/components/ui/toast-service';
import { waitForNextFrame, type useDiyExport } from '../export/use-diy-export';

type WorkspaceSubmitOptions = Pick<ReturnType<typeof useDiyEditor>, 'draft' | 'getCurrentDraft' | 'submitDraft'> & {
  router: ReturnType<typeof useRouter>;
  captureOrderPrintImagesForSubmit: ReturnType<typeof useDiyExport>['captureOrderPrintImagesForSubmit'];
  closeAllEditorPopups: () => void;
  mode: 'single' | 'dual';
  isDualMode: boolean;
  hasEditableContent: boolean;
  leaving: boolean;
  /** 页面共享忙状态，工具面板和其他事务读取同一值，不额外建立全局锁。 */
  submitting: boolean;
  setSubmitting: (value: boolean) => void;
};

function hasVisibleSceneContent(elements: { visible: boolean }[]) {
  return elements.some((item) => item.visible);
}

/** 提交仅导出并保存草稿，成功携 draftId 到订单确认页，不创建/支付订单。
 * 卸载后停止后续持久化、提示与跳转；已经开始的原生截图/领域写入无法撤销。
 */
export function useWorkspaceSubmit({ router, draft, getCurrentDraft, submitDraft,
  captureOrderPrintImagesForSubmit, closeAllEditorPopups, mode, isDualMode,
  hasEditableContent, leaving, submitting, setSubmitting }: WorkspaceSubmitOptions) {
  const [missingForegroundConfirmVisible, setMissingForegroundConfirmVisible] = useState(false);
  const submitActiveRef = useRef(true);
  // React 状态用于共享忙反馈；同步 ref 拦截同一帧、尚未重渲染的重复点击。
  const submitInFlightRef = useRef(false);
  useEffect(() => {
    submitActiveRef.current = true;
    return () => { submitActiveRef.current = false; };
  }, []);

  /** 提交制作后直接进入订单确认，订单页继续承接登录和支付。 */
  const handleSubmit = useCallback(async () => {
    if (submitting || submitInFlightRef.current || !submitActiveRef.current) {
      return;
    }
    submitInFlightRef.current = true;

    let submitStage = "prepare";

    try {
      setMissingForegroundConfirmVisible(false);
      closeAllEditorPopups();
      setSubmitting(true);
      // 每次提交都在当前页面的隐藏导出画布重新生成组合预览和印刷图。
      // 不能复用旧缩略图，否则慢速图片加载期间曾截到的裸机图会一路带到订单。
      await waitForNextFrame();
      if (!submitActiveRef.current) return;
      submitStage = "capture";
      const exportImages = await captureOrderPrintImagesForSubmit();
      if (!submitActiveRef.current) return;
      submitStage = "save";
      const savedDraft = await submitDraft({
        ...exportImages,
      });

      if (!savedDraft) {
        throw new Error("submit draft failed");
      }
      if (!submitActiveRef.current) return;
      router.replace({
        pathname: "/order-confirm",
        params: { draftId: savedDraft.draftId },
      });
    } catch (error) {
      if (!submitActiveRef.current) return;
      debugLog(
        "diy-editor",
        "提交设计失败",
        {
          stage: submitStage,
          mode,
          message: error instanceof Error ? error.message : String(error),
        },
        "error",
      );
      if (submitStage === "capture") {
        showGlobalToast("成品生成失败，请返回编辑页重试");
      } else {
        showGlobalToast("设计保存失败，请稍后重试");
      }
    } finally {
      submitInFlightRef.current = false;
      if (submitActiveRef.current) setSubmitting(false);
    }
  }, [
    captureOrderPrintImagesForSubmit,
    closeAllEditorPopups,
    mode,
    router,
    setSubmitting,
    submitDraft,
    submitting,
  ]);

  const handleRequestSubmit = useCallback(() => {
    if (leaving || submitting) {
      return;
    }

    if (!hasEditableContent) {
      showGlobalToast("请先添加设计图，再提交制作");
      return;
    }

    closeAllEditorPopups();
    const currentDraft = getCurrentDraft() ?? draft;
    const foregroundMissing =
      isDualMode &&
      currentDraft &&
      !hasVisibleSceneContent(currentDraft.scenes.foreground.elements);

    if (foregroundMissing) {
      setMissingForegroundConfirmVisible(true);
      return;
    }

    void handleSubmit();
  }, [
    closeAllEditorPopups,
    draft,
    getCurrentDraft,
    handleSubmit,
    hasEditableContent,
    isDualMode,
    leaving,
    submitting,
  ]);


  return { handleSubmit, handleRequestSubmit, missingForegroundConfirmVisible,
    setMissingForegroundConfirmVisible };
}
