import type { useDiyImageCropLogic } from './index.logic';

/** 保持原裁剪路由契约；mimeType 暂时保留，旧页不读取该字段。 */
export type DiyImageCropRouteParams = {
  draftId?: string | string[];
  model?: string | string[];
  brand?: string | string[];
  scene?: string | string[];
  mode?: string | string[];
  imageUri?: string | string[];
  imageWidth?: string | string[];
  imageHeight?: string | string[];
  fileName?: string | string[];
  mimeType?: string | string[];
};

export type CropPreset = {
  /** 预设 key。 */
  key: 'free' | '4:3' | '9:16' | '1:1';
  /** 展示名称。 */
  label: string;
  /** 固定比例。 */
  aspectRatio: number | null;
};

/** 由唯一页面 Hook 推导视图契约，不复制手势和几何状态。 */
export type DiyImageCropViewModel = ReturnType<typeof useDiyImageCropLogic>;

export type CropStageProps = Pick<DiyImageCropViewModel,
  'scaleSize' | 'handleStageLayout' | 'stageHeight' | 'imageUri' | 'displayFrame' | 'cropRect' | 'moveGesture' | 'northWestGesture' | 'northEastGesture' | 'southWestGesture' | 'southEastGesture' | 'mode'
>;
