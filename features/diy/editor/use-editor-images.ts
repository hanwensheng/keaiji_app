/** 相册/相机导入与裁剪导航：权限/动图/图层预算检查通过后先保存现有编辑，再导入素材。 */
import {
  useCallback,
  useRef,
} from 'react';
import {
  readFileHeaderBytes,
} from '@/utils/file-system';
import {
  classifyDiyImageAsset,
} from '../image/image-format';
import {
  DIY_ANIMATED_IMAGE_UNSUPPORTED_MESSAGE,
} from '../document/constants';
import * as ImagePicker from 'expo-image-picker';
import {
  addImageAssetToDraft,
} from '../draft';
import type {
  useEditorState,
} from './use-editor-state';
import type {
  useEditorMutations,
} from './use-editor-mutations';

import { useEditorAssetMutation } from './use-editor-asset-mutation';
import type { useEditorSaveLifecycle } from './save-lifecycle';

export function useEditorImages(context: Pick<ReturnType<typeof useEditorState> & ReturnType<typeof useEditorMutations>,

  'setErrorMessage'
  | 'draftRef'
  | 'rejectElementAddition'
  | 'commitDraftState'
  | 'selectedElementIdRef'
  | 'setUiState'> & Pick<ReturnType<typeof useEditorSaveLifecycle>, 'persistCurrentDraft'>) {
  const {
    setErrorMessage,
    draftRef,
    rejectElementAddition,
    persistCurrentDraft,
    selectedElementIdRef,
    setUiState,
  } = context;

  const { capture, finish } = useEditorAssetMutation(context);
  const pickerBusy = useRef(false);

  /**
   * 拒绝进入画布的动图格式。
   *
   * Android 的原生 SVG 图片渲染遇到多帧图片（GIF / 动画 WebP）会拿不到 Bitmap
   * 并直接崩溃，动画 WebP 的 3D 纹理也会静默为空，因此在写入草稿前统一拦截。
   * 只读文件头字节，不会把整张图片读进内存；读取失败时按 mime/文件名兜底。
   */
  const rejectAnimatedPickerAsset = useCallback(
    async (asset: { uri: string; fileName?: string | null; mimeType?: string | null }, isCurrent: () => boolean) => {
      const headBytes = await readFileHeaderBytes(asset.uri);
      const kind = classifyDiyImageAsset({
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        headBytes,
      });

      if (kind === 'static-image') {
        return false;
      }

      if (isCurrent()) setErrorMessage(DIY_ANIMATED_IMAGE_UNSUPPORTED_MESSAGE);
      return true;
    },
    [setErrorMessage]
  );

  /**
   * 从相册或相机选择图片并直接加入当前编辑场景。
   * 普通图片不再经过裁剪页，原图会复制到草稿沙盒后生成可编辑图层。
   */
  const addImageFromPicker = useCallback(async (source: 'library' | 'camera' = 'library') => {
    const guard = capture();
    const currentDraft = draftRef.current;

    if (!currentDraft || !guard || pickerBusy.current) {
      return false;
    }

    if (rejectElementAddition(currentDraft)) {
      return false;
    }

    pickerBusy.current = true;
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();

        if (!guard.isCurrent()) return false;
        if (!permission.granted) {
          setErrorMessage(
            permission.canAskAgain
              ? '请允许壳爱记使用相机后再拍摄图片。'
              : '相机权限未开启，请在系统设置中允许壳爱记使用相机后重试。'
          );
          return false;
        }
      }

      // iOS PHPicker 支持选择有限照片，不要求整库授权。
      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1 })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: false,
            allowsMultipleSelection: false,
            quality: 1,
          });

      if (!guard.isCurrent() || result.canceled || !result.assets?.length) {
        return false;
      }

      const pickedAsset = result.assets[0];

      if (await rejectAnimatedPickerAsset(pickedAsset, guard.isCurrent) || !guard.isCurrent()) {
        return false;
      }

      const latest = await persistCurrentDraft();
      if (!latest || !guard.isCurrent() || rejectElementAddition(latest)) return false;
      const savedResult = await addImageAssetToDraft({
        draftId: latest.draftId,
        scene: latest.activeScene,
        isCancelled: () => !guard.isCurrent(),
        name: pickedAsset.fileName ?? '图片',
        asset: {
          uri: pickedAsset.uri,
          fileName: pickedAsset.fileName ?? undefined,
          mimeType: pickedAsset.mimeType,
          width: pickedAsset.width ?? 0,
          height: pickedAsset.height ?? 0,
          source: 'picker',
          kind: 'editor-image',
        },
      });

      if (!guard.isCurrent()) return false;
      if (!savedResult) {
        setErrorMessage('添加图片失败，请稍后重试。');
        return false;
      }

      if (!await finish(savedResult, guard)) return false;
      selectedElementIdRef.current = savedResult.elementId;
      setUiState((current) => ({
        ...current,
        activeTool: null,
        selectedElementId: savedResult.elementId,
      }));
      return true;
    } catch {
      if (!guard.isCurrent()) return false;
      setErrorMessage(
        source === 'camera'
          ? '打开相机失败，请检查相机权限或稍后再试。'
          : '读取相册失败，请检查权限或稍后再试。'
      );
      return false;
    } finally {
      pickerBusy.current = false;
    }
  }, [capture, finish, persistCurrentDraft, rejectAnimatedPickerAsset, rejectElementAddition, draftRef, setErrorMessage, selectedElementIdRef, setUiState]);

  return {
    addImageFromPicker,
  };
}
