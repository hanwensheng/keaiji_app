import { useCallback, useRef, useState } from 'react';
import { AppState, BackHandler, InteractionManager, Platform } from 'react-native';
import { useFocusEffect, type useRouter } from 'expo-router';
import { case3dElapsedMs, case3dTrace } from '@/api';
import { buildDiyPreviewTextures, createPreviewSession, deletePreviewSession } from '@/features/diy/preview/session';
import { hasRequiredDiyPreviewBackground, shouldShowDiyRingLayer } from '@/features/diy/document/queries';
import type { useDiyEditor } from '@/features/diy/editor/use-diy-editor';
import { showGlobalToast } from '@/components/ui/toast-service';
import { createExportSignature } from '@/features/diy/export/snapshot';
import { releaseDiyTemporaryExportFiles } from '@/features/diy/export/temporary-files';
import type { useDiyExport } from '../export/use-diy-export';

type Editor = ReturnType<typeof useDiyEditor>;
type WorkspacePreviewOptions = Pick<Editor, 'draft' | 'getCurrentDraft'> & {
  router: ReturnType<typeof useRouter>;
  capturePreviewTextures: ReturnType<typeof useDiyExport>['capturePreviewTextures'];
  closeAllEditorPopups: () => void;
  isDualMode: boolean;
  workspaceMode: 'overview' | 'fine-editor';
  blocked?: boolean;
};

function hasVisibleSceneContent(elements: { visible: boolean }[]) {
  return elements.some((item) => item.visible);
}

/** 仅管理当前工作区的预览请求与内存会话，草稿和截图队列由页面注入。
 * token 覆盖等待交互、截图和返回时序；临时预览失败不使用旧印刷图冒充最新设计。
 */
export function useWorkspacePreview({ router, draft, getCurrentDraft, capturePreviewTextures,
  closeAllEditorPopups, isDualMode, workspaceMode, blocked }: WorkspacePreviewOptions) {
  const previewRequestTokenRef = useRef(0);
  const previewOpeningRef = useRef(false);
  const [previewing, setPreviewing] = useState(false);
  const pendingInteractionRef = useRef<ReturnType<typeof InteractionManager.runAfterInteractions> | null>(null);

  // 返回时复位 UI；失焦时先使旧任务失效，不让稍后完成的截图发起跳转。
  useFocusEffect(
    useCallback(() => {
      previewRequestTokenRef.current += 1;
      previewOpeningRef.current = false;
      setPreviewing(false);
      closeAllEditorPopups();

      const backSubscription = BackHandler.addEventListener('hardwareBackPress', () => previewOpeningRef.current);
      const subscription = AppState.addEventListener('change', state => {
        if (state !== 'active') {
          previewRequestTokenRef.current += 1;
          pendingInteractionRef.current?.cancel();
          previewOpeningRef.current = false;
          setPreviewing(false);
        }
      });
      return () => {
        subscription.remove();
        backSubscription.remove();
        pendingInteractionRef.current?.cancel();
        previewRequestTokenRef.current += 1;
        previewOpeningRef.current = false;
      };
    }, [closeAllEditorPopups]),
  );


  /** 背景门禁 → 关闭弹层 → 等交互 → 最新截图 → 轻量 sessionId 导航。 */
  const handleOpenPreview = useCallback(async () => {
    if (blocked || previewOpeningRef.current) {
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
    pendingInteractionRef.current = InteractionManager.runAfterInteractions(() => {
      case3dTrace("DIY预览", "交互等待完成", {
        platform: Platform.OS,
        waitMs: case3dElapsedMs(previewRequestedAt),
      });
      void (async () => {
        // 失焦会使 token 失效；旧排队任务不能再生成会话或释放新任务的锁。
        if (previewRequestTokenRef.current !== requestToken) return;
        let didNavigate = false;
        let releaseTextures: (() => void) | undefined;

        try {
          const result = await capturePreviewTextures({
            // 总览和精调都按当前设计场景预览；不传场景只供首页/订单展示完整成品。
            activeScene: currentDraft.activeScene,
            isCancelled: () => previewRequestTokenRef.current !== requestToken,
          });
          releaseTextures = () => {
            releaseDiyTemporaryExportFiles([result.imageUri, result.backgroundTextureUri, result.foregroundTextureUri]);
          };
          // 素材与商品元数据取截图快照；失焦/后台不跳转，编辑变化按失败解锁。
          if (previewRequestTokenRef.current !== requestToken) return;
          const current = getCurrentDraft();
          if (!current || createExportSignature(current) !== result.expectedExportSignature) {
            throw new Error('DIY preview snapshot is outdated');
          }
          const latestDraft = result.draft;
          const hasForegroundContent = hasVisibleSceneContent(latestDraft.scenes.foreground.elements);
          const previewTextures = buildDiyPreviewTextures({
            craftMode: isDualMode ? 'dual' : 'single',
            printImg1Uri: isDualMode ? result.backgroundTextureUri : result.foregroundTextureUri,
            printImg2Uri: isDualMode ? result.foregroundTextureUri : undefined,
            hasForegroundContent,
            activeScene: result.activeScene,
          });
          const uri = result.imageUri;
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
          }, releaseTextures);
          releaseTextures = undefined; // 所有权交给 session，离开预览页时释放。
          try {
            router.push({
              pathname: "/design-preview",
              params: { sessionId },
            });
          } catch (error) {
            deletePreviewSession(sessionId);
            throw error;
          }
          didNavigate = true;
          previewOpeningRef.current = false;
          setPreviewing(false);
        } catch {
          if (previewRequestTokenRef.current !== requestToken) return;
          showGlobalToast("预览生成失败，请稍后重试");
        } finally {
          releaseTextures?.();
          if (!didNavigate && previewRequestTokenRef.current === requestToken) {
            previewOpeningRef.current = false;
            setPreviewing(false);
          }
        }
      })();
    });
  }, [
    blocked,
    capturePreviewTextures,
    closeAllEditorPopups,
    draft,
    getCurrentDraft,
    isDualMode,
    router,
    workspaceMode,
  ]);


  return { handleOpenPreview, previewing, previewOpeningRef };
}
