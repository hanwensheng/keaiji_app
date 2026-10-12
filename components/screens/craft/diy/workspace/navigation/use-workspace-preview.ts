import { useCallback, useRef, useState } from 'react';
import { InteractionManager, Platform } from 'react-native';
import { useFocusEffect, type useRouter } from 'expo-router';
import { case3dElapsedMs, case3dTrace, debugLog } from '@/api';
import { buildDiyPreviewTextures, createPreviewSession } from '@/features/diy-editor/preview-session';
import { hasRequiredDiyPreviewBackground, shouldShowDiyRingLayer } from '@/features/diy-editor/utils';
import type { useDiyEditor } from '@/features/diy-editor/use-diy-editor';
import { showGlobalToast } from '@/components/ui/toast-service';
import type { useDiyExport } from '../export/use-diy-export';

type Editor = ReturnType<typeof useDiyEditor>;
type WorkspacePreviewOptions = Pick<Editor, 'draft' | 'getCurrentDraft'> & {
  router: ReturnType<typeof useRouter>;
  captureOrderPrintImages: ReturnType<typeof useDiyExport>['captureOrderPrintImages'];
  closeAllEditorPopups: () => void;
  isDualMode: boolean;
  workspaceMode: 'overview' | 'fine-editor';
};

function hasVisibleSceneContent(elements: { visible: boolean }[]) {
  return elements.some((item) => item.visible);
}

/** 仅管理当前工作区的预览请求与内存会话，草稿和截图队列由页面注入。
 * token 覆盖等待交互、截图和返回时序；不改变旧预览的持久图片降级策略。
 */
export function useWorkspacePreview({ router, draft, getCurrentDraft, captureOrderPrintImages,
  closeAllEditorPopups, isDualMode, workspaceMode }: WorkspacePreviewOptions) {
  const previewRequestTokenRef = useRef(0);
  const previewOpeningRef = useRef(false);
  const [previewing, setPreviewing] = useState(false);

  // 返回时复位 UI；失焦时先使旧任务失效，不让稍后完成的截图发起跳转。
  useFocusEffect(
    useCallback(() => {
      previewRequestTokenRef.current += 1;
      previewOpeningRef.current = false;
      setPreviewing(false);
      closeAllEditorPopups();

      return () => {
        previewRequestTokenRef.current += 1;
        previewOpeningRef.current = false;
      };
    }, [closeAllEditorPopups]),
  );


  /** 背景门禁 → 关闭弹层 → 等交互 → 最新截图 → 轻量 sessionId 导航。 */
  const handleOpenPreview = useCallback(async () => {
    if (previewOpeningRef.current) {
      return;
    }

    const currentDraft = getCurrentDraft() ?? draft;
    if (
      !currentDraft ||
      !hasRequiredDiyPreviewBackground(currentDraft.product.craftMode, {
        hasBackgroundContent: hasVisibleSceneContent(
          currentDraft.scenes.background.elements,
        ),
        hasForegroundContent: hasVisibleSceneContent(
          currentDraft.scenes.foreground.elements,
        ),
      })
    ) {
      showGlobalToast("请先设置背景图");
      return;
    }

    previewOpeningRef.current = true;
    setPreviewing(true);
    closeAllEditorPopups();
    const previewRequestedAt = Date.now();
    const requestToken = previewRequestTokenRef.current + 1;
    previewRequestTokenRef.current = requestToken;
    InteractionManager.runAfterInteractions(() => {
      case3dTrace("DIY预览", "交互等待完成", {
        platform: Platform.OS,
        waitMs: case3dElapsedMs(previewRequestedAt),
      });
      void (async () => {
        // 失焦会使 token 失效；旧排队任务不能再生成会话或释放新任务的锁。
        if (previewRequestTokenRef.current !== requestToken) return;
        let didNavigate = false;

        try {
          const latestDraft = getCurrentDraft() ?? draft;
          const hasAnyVisibleContent = Boolean(
            latestDraft &&
            [
              ...latestDraft.scenes.background.elements,
              ...latestDraft.scenes.foreground.elements,
            ].some((element) => element.visible),
          );
          let exportImages:
            | Awaited<ReturnType<typeof captureOrderPrintImages>>
            | undefined;
          let liveCaptureError: unknown;

          if (hasAnyVisibleContent) {
            try {
              exportImages = await captureOrderPrintImages({
                textureResult: "tmpfile",
                traceSource: "preview",
              });
            } catch (error) {
              liveCaptureError = error;
              debugLog(
                "diy-editor",
                "实时预览截图失败，尝试已保存图片",
                {
                  message:
                    error instanceof Error ? error.message : String(error),
                },
                "warn",
              );
            }
          }

          const previewImages =
            exportImages ??
            (latestDraft?.renderedPreviewUri && latestDraft.printImg1Uri
              ? {
                  renderedPreviewUri: latestDraft.renderedPreviewUri,
                  printImg1Uri: latestDraft.printImg1Uri,
                  printImg2Uri: latestDraft.printImg2Uri,
                }
              : undefined);
          const uri =
            previewImages?.renderedPreviewUri ??
            latestDraft?.product.caseBackImageUri ??
            latestDraft?.product.caseBaseImageUri;

          if (hasAnyVisibleContent && !uri) {
            throw liveCaptureError ?? new Error("preview image is unavailable");
          }

          if (previewRequestTokenRef.current !== requestToken) {
            return;
          }

          const hasForegroundContent = latestDraft
            ? hasVisibleSceneContent(latestDraft.scenes.foreground.elements)
            : false;
          const previewTextures = buildDiyPreviewTextures({
            craftMode: isDualMode ? "dual" : "single",
            printImg1Uri: previewImages?.printImg1Uri,
            printImg2Uri: previewImages?.printImg2Uri,
            hasForegroundContent,
          });
          const shouldShowPreviewRingLayer =
            workspaceMode === "fine-editor"
              ? Boolean(
                  latestDraft?.product.caseRingImageUri &&
                    latestDraft.product.materialVariantKey?.toLowerCase() === "mag-safe",
                )
              : shouldShowDiyRingLayer(latestDraft);
          const sessionId = createPreviewSession({
            source: "editor",
            title: "预览",
            imageUri: uri,
            modelUrl: latestDraft?.product.caseModelGlbUri,
            modelName: latestDraft?.product.modelName,
            brandName: latestDraft?.product.brandName,
            brandLogoUri: latestDraft?.product.brandLogoUri,
            effectLabel: latestDraft?.product.effectLabel,
            materialLabel: latestDraft?.product.materialLabel,
            baseTextureUri:
              latestDraft?.product.caseBackImageUri ??
              latestDraft?.product.caseBaseImageUri,
            caseMaterialTextureUri: latestDraft?.product.caseMaterialImageUri,
            maskTextureUri: latestDraft?.product.caseMaskImageUri,
            ...previewTextures,
            ...(!isDualMode && shouldShowPreviewRingLayer
              ? { foregroundTextureUnderRing: true }
              : {}),
            ringTextureUri:
              shouldShowPreviewRingLayer
                ? latestDraft?.product.caseRingImageUri
                : undefined,
            texturesReady: true,
            allowZRotation: false,
          });
          router.push({
            pathname: "/design-preview",
            params: { sessionId },
          });
          didNavigate = true;
          previewOpeningRef.current = false;
          setPreviewing(false);
        } catch {
          if (previewRequestTokenRef.current !== requestToken) return;
          showGlobalToast("预览生成失败，请稍后重试");
        } finally {
          if (!didNavigate && previewRequestTokenRef.current === requestToken) {
            previewOpeningRef.current = false;
            setPreviewing(false);
          }
        }
      })();
    });
  }, [
    captureOrderPrintImages,
    closeAllEditorPopups,
    draft,
    getCurrentDraft,
    isDualMode,
    router,
    workspaceMode,
  ]);


  return { handleOpenPreview, previewing, previewOpeningRef };
}

