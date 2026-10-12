import { useCallback, useState } from 'react';
import { BackHandler, Platform } from 'react-native';
import { useFocusEffect, type useRouter } from 'expo-router';
import { debugLog } from '@/api';
import { showGlobalToast } from '@/components/ui/toast-service';
import type { useDiyEditor } from '@/features/diy/editor/use-diy-editor';
import { waitForNextFrame } from '../export/use-diy-export';
import type { useWorkspaceSave } from '../save/use-workspace-save';

type WorkspaceLeaveOptions = Pick<ReturnType<typeof useDiyEditor>, 'closeTool' | 'selectElement' | 'hasUnsavedChanges'> & {
  router: ReturnType<typeof useRouter>;
  handleSave: ReturnType<typeof useWorkspaceSave>['handleSave'];
  closeAllEditorPopups: () => void;
  hasEditorLayers: boolean;
  hasEditableContent: boolean;
  workspaceMode: 'overview' | 'fine-editor';
  setWorkspaceMode: (mode: 'overview' | 'fine-editor') => void;
  /** 三个忙状态同时供工具面板和保存生命周期使用，由页面统一协调，避免 Hook 循环。 */
  submitting: boolean;
  leaving: boolean;
  setLeaving: (value: boolean) => void;
  fineEditorConfirming: boolean;
  setFineEditorConfirming: (value: boolean) => void;
};

/** 精调确认与离开确认共用保存失败门禁；Android 返回不能绕开精调保存。
 * 无改动直接返回，保存失败保留当前编辑状态；无返回栈时仍回首页。
 */
export function useWorkspaceLeave({ router, handleSave, closeAllEditorPopups, closeTool,
  selectElement, hasUnsavedChanges, hasEditorLayers, hasEditableContent, workspaceMode,
  setWorkspaceMode, submitting, leaving, setLeaving, fineEditorConfirming,
  setFineEditorConfirming }: WorkspaceLeaveOptions) {
  const [leaveConfirmVisible, setLeaveConfirmVisible] = useState(false);

  /** 精调确认是最终图进入草稿首页的保存边界。 */
  const handleConfirmFineEditor = useCallback(async () => {
    if (fineEditorConfirming || submitting || leaving) {
      return;
    }

    setFineEditorConfirming(true);

    try {
      if (hasEditorLayers) {
        const savedDraft = await handleSave({ showLoading: false });

        if (!savedDraft) {
          throw new Error("fine editor draft save failed");
        }
      }

      closeTool();
      selectElement(undefined);
      setWorkspaceMode("overview");
    } catch (error) {
      debugLog(
        "diy-editor",
        "精调返回保存失败",
        { message: error instanceof Error ? error.message : String(error) },
        "warn",
      );
      showGlobalToast("保存设计失败，请稍后重试");
    } finally {
      setFineEditorConfirming(false);
    }
  }, [
    closeTool,
    fineEditorConfirming,
    handleSave,
    hasEditorLayers,
    leaving,
    selectElement,
    setFineEditorConfirming,
    setWorkspaceMode,
    submitting,
  ]);


  const handleRequestLeave = useCallback(() => {
    if (leaving || submitting) {
      return;
    }

    closeAllEditorPopups();

    if (!hasUnsavedChanges) {
      if (router.canGoBack()) {
        router.back();
        return;
      }

      router.replace("/home");
      return;
    }

    setLeaveConfirmVisible(true);
  }, [
    closeAllEditorPopups,
    hasUnsavedChanges,
    leaving,
    router,
    submitting,
  ]);

  const handleConfirmLeave = useCallback(async () => {
    if (leaving) {
      return;
    }

    setLeaving(true);
    try {
      await waitForNextFrame();
      if (hasEditableContent) {
        const savedDraft = await handleSave({ showLoading: false });

        if (!savedDraft) {
          throw new Error("leave export failed");
        }
      }
    } catch {
      setLeaving(false);
      return;
    }

    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace("/home");
  }, [
    handleSave,
    hasEditableContent,
    leaving,
    router,
    setLeaving,
  ]);

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android") {
        return undefined;
      }

      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        () => {
          if (workspaceMode === "fine-editor") {
            void handleConfirmFineEditor();
          } else {
            handleRequestLeave();
          }
          return true;
        },
      );

      return () => subscription.remove();
    }, [handleConfirmFineEditor, handleRequestLeave, workspaceMode]),
  );


  return { leaveConfirmVisible, setLeaveConfirmVisible, handleConfirmFineEditor,
    handleRequestLeave, handleConfirmLeave };
}
