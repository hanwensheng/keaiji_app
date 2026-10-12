/** 相册/相机导入与裁剪导航：权限/动图/图层预算检查通过后先保存现有编辑，再导入素材。 */
import {
  useRouter,
} from 'expo-router';
import {
  useCallback,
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
  cloneDraft,
} from '../document/queries';
import {
  saveDiyDraft,
  addImageAssetToDraft,
} from '../draft';
import type {
  useEditorState,
} from './use-editor-state';
import type {
  useEditorMutations,
} from './use-editor-mutations';
import type {
  useEditorHistory,
} from './use-editor-history';

export function useEditorImages(context: Pick<ReturnType<typeof useEditorState> & ReturnType<typeof useEditorMutations> & ReturnType<typeof useEditorHistory>,

  'setErrorMessage'
  | 'draftRef'
  | 'rejectElementAddition'
  | 'pushHistorySnapshot'
  | 'commitDraftState'
  | 'selectedElementIdRef'
  | 'setUiState'>) {
  const {
    setErrorMessage,
    draftRef,
    rejectElementAddition,
    pushHistorySnapshot,
    commitDraftState,
    selectedElementIdRef,
    setUiState,
  } = context;

  const router = useRouter();

  /**
   * 拒绝进入画布的动图格式。
   *
   * Android 的原生 SVG 图片渲染遇到多帧图片（GIF / 动画 WebP）会拿不到 Bitmap
   * 并直接崩溃，动画 WebP 的 3D 纹理也会静默为空，因此在写入草稿前统一拦截。
   * 只读文件头字节，不会把整张图片读进内存；读取失败时按 mime/文件名兜底。
   */
  const rejectAnimatedPickerAsset = useCallback(
    async (asset: { uri: string; fileName?: string | null; mimeType?: string | null }) => {
      const headBytes = await readFileHeaderBytes(asset.uri);
      const kind = classifyDiyImageAsset({
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        headBytes,
      });

      if (kind === 'static-image') {
        return false;
      }

      setErrorMessage(DIY_ANIMATED_IMAGE_UNSUPPORTED_MESSAGE);
      return true;
    },
    [setErrorMessage]
  );

  /**
   * 从相册或相机选择图片并直接加入当前编辑场景。
   * 普通图片不再经过裁剪页，原图会复制到草稿沙盒后生成可编辑图层。
   */
  const addImageFromPicker = useCallback(async (source: 'library' | 'camera' = 'library') => {
    const currentDraft = draftRef.current;

    if (!currentDraft) {
      return false;
    }

    if (rejectElementAddition(currentDraft)) {
      return false;
    }

    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();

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

      if (result.canceled || !result.assets?.length) {
        return false;
      }

      const pickedAsset = result.assets[0];

      if (await rejectAnimatedPickerAsset(pickedAsset)) {
        return false;
      }

      const previousDraft = cloneDraft(currentDraft);
      // 素材插入会读取持久化草稿，先保存当前拖动/图层修改，避免返回相册后恢复旧快照。
      await saveDiyDraft(currentDraft);
      const savedResult = await addImageAssetToDraft({
        draftId: currentDraft.draftId,
        scene: currentDraft.activeScene,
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

      if (!savedResult) {
        setErrorMessage('添加图片失败，请稍后重试。');
        return false;
      }

      pushHistorySnapshot(previousDraft);
      commitDraftState(savedResult.draft);
      selectedElementIdRef.current = savedResult.elementId;
      setUiState((current) => ({
        ...current,
        activeTool: null,
        selectedElementId: savedResult.elementId,
      }));
      return true;
    } catch {
      setErrorMessage(
        source === 'camera'
          ? '打开相机失败，请检查相机权限或稍后再试。'
          : '读取相册失败，请检查权限或稍后再试。'
      );
      return false;
    }
  }, [commitDraftState, pushHistorySnapshot, rejectAnimatedPickerAsset, rejectElementAddition, draftRef, setErrorMessage, selectedElementIdRef, setUiState]);

  /**
   * 发起“相册选择 -> 裁剪页”的抠图链路。
   * 裁剪完成后调用抠图服务，成功后先挂起到待确认区。
   */
  const addCutoutFromPicker = useCallback(async () => {
    const currentDraft = draftRef.current;

    if (!currentDraft) {
      return;
    }

    if (rejectElementAddition(currentDraft)) {
      return;
    }

    try {
      // 受限相册授权沿用普通图片导入的选图行为。
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        allowsMultipleSelection: false,
        quality: 1,
      });

      if (result.canceled || !result.assets?.length) {
        return;
      }

      const pickedAsset = result.assets[0];

      if (await rejectAnimatedPickerAsset(pickedAsset)) {
        return;
      }

      selectedElementIdRef.current = undefined;
      setUiState((current) => ({
        ...current,
        activeTool: null,
        selectedElementId: undefined,
      }));

      router.push({
        pathname: '/diy-image-crop',
        params: {
          draftId: currentDraft.draftId,
          model: currentDraft.product.modelName,
          brand: currentDraft.product.brandName,
          scene: currentDraft.activeScene,
          mode: 'cutout',
          imageUri: pickedAsset.uri,
          imageWidth: String(pickedAsset.width ?? 0),
          imageHeight: String(pickedAsset.height ?? 0),
          fileName: pickedAsset.fileName ?? '抠图照片',
          mimeType: pickedAsset.mimeType ?? undefined,
        },
      });
    } catch {
      setErrorMessage('读取相册失败，请检查权限或稍后再试。');
    }
  }, [rejectAnimatedPickerAsset, rejectElementAddition, router, draftRef, selectedElementIdRef, setUiState, setErrorMessage]);

  return {
    addImageFromPicker,
    addCutoutFromPicker,
  };
}
