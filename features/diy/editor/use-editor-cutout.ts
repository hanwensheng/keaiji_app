/** 抠图操作：仅处理选中图片的预览请求和确认替换，共用同步请求锁。 */
import {
  useState,
  useEffect,
  useRef,
  useCallback,
} from 'react';
import {
  requestSelectedImageCutout,
  replaceImageWithCutoutResult,
} from '../draft';
import type {
  PreparedSelectedImageCutout,
} from '../draft';
import {
  findDiyElementLocation,
} from './state';
import { useEditorAssetMutation } from './use-editor-asset-mutation';
import type { useEditorSaveLifecycle } from './save-lifecycle';
import type {
  useEditorState,
} from './use-editor-state';

export function useEditorCutout(context: Pick<ReturnType<typeof useEditorState>,

  'draftRef'
  | 'setErrorMessage'
  | 'selectedElementIdRef'
  | 'commitDraftState'> & Pick<ReturnType<typeof useEditorSaveLifecycle>, 'persistCurrentDraft'>) {
  const {
    draftRef,
    setErrorMessage,
    selectedElementIdRef,
    persistCurrentDraft,
  } = context;

  const { capture, finish } = useEditorAssetMutation(context);
  const [isCuttingOut, setIsCuttingOut] = useState(false);

  /** 抠图请求与确认共用同步锁，防止同一帧重复发起；finally 必须释放。 */
  const cuttingOutRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  /** 请求当前选中图片的抠图预览，不修改草稿或画布。 */
  const cutoutSelectedImage = useCallback(async () => {
    if (cuttingOutRef.current) {
      return null;
    }

    const currentDraft = draftRef.current;
    const selectedLocation = findDiyElementLocation(currentDraft, selectedElementIdRef.current);

    if (!currentDraft || !selectedLocation || selectedLocation.element.type !== 'image') {
      setErrorMessage('请先选中一张普通图片。');
      return null;
    }

    const guard = capture();
    if (!guard) return null;
    const selectedImageElement = selectedLocation.element;
    const sourceAsset = currentDraft.assets.find(
      (item) => item.id === selectedImageElement.assetId
    );

    if (!sourceAsset?.uri) {
      setErrorMessage('未找到原始图片，请重新添加后再试。');
      return null;
    }

    cuttingOutRef.current = true;
    setIsCuttingOut(true);

    try {
      await persistCurrentDraft();
      if (!guard.isCurrent()) return null;
      const preparedCutout = await requestSelectedImageCutout({
        draftId: currentDraft.draftId,
        elementId: selectedImageElement.id,
      });

      if (!guard.isCurrent()) return null;
      if (!preparedCutout) {
        throw new Error('抠图失败，请稍后重试。');
      }

      return {
        status: 'success' as const,
        sourceUri: sourceAsset.uri,
        resultUri: preparedCutout.remoteUri,
        preparedCutout,
      };
    } catch (error) {
      if (!guard.isCurrent()) return null;
      return {
        status: 'failure' as const,
        sourceUri: sourceAsset.uri,
        message:
          error instanceof Error && error.message.trim()
            ? error.message
            : '抠图失败，请稍后重试。',
      };
    } finally {
      cuttingOutRef.current = false;
      if (mountedRef.current) setIsCuttingOut(false);
    }
  }, [capture, persistCurrentDraft, draftRef, selectedElementIdRef, setErrorMessage]);

  /** 用户确认预览结果后，才将透明图写入草稿并替换当前图层。 */
  const confirmSelectedImageCutout = useCallback(
    async (preparedCutout: PreparedSelectedImageCutout) => {
      if (cuttingOutRef.current) {
        return null;
      }

      const currentDraft = draftRef.current;
      const sourceAsset = currentDraft?.assets.find(
        (item) => item.id === preparedCutout.sourceAssetId
      );

      if (!currentDraft || !sourceAsset?.uri) {
        return {
          status: 'failure' as const,
          sourceUri: sourceAsset?.uri ?? preparedCutout.remoteUri,
          message: '原始图片已变更，请重新发起抠图。',
        };
      }

      const guard = capture();
      if (!guard) return null;
      cuttingOutRef.current = true;
      setIsCuttingOut(true);

      try {
        await persistCurrentDraft();
        if (!guard.isCurrent()) return null;
        const savedResult = await replaceImageWithCutoutResult({
          draftId: currentDraft.draftId,
          preparedCutout,
          isCancelled: () => !guard.isCurrent(),
        });

        if (!guard.isCurrent()) return null;
        if (!savedResult) {
          throw new Error('原始图片已变更，请重新发起抠图。');
        }

        if (!await finish(savedResult, guard, preparedCutout.sourceAssetId)) {
          throw new Error('原始图片已变更，请重新发起抠图。');
        }
        return { status: 'success' as const };
      } catch (error) {
        if (!guard.isCurrent()) return null;
        return {
          status: 'failure' as const,
          sourceUri: sourceAsset.uri,
          message:
            error instanceof Error && error.message.trim()
              ? error.message
              : '抠图替换失败，请稍后重试。',
        };
      } finally {
        cuttingOutRef.current = false;
        if (mountedRef.current) setIsCuttingOut(false);
      }
    },
    [capture, finish, persistCurrentDraft, draftRef]
  );

  return {
    isCuttingOut,
    cutoutSelectedImage,
    confirmSelectedImageCutout,
  };
}
