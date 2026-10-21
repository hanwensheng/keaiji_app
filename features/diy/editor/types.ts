/** 编辑 Hook 的入参和临时事务类型。 */
import type {
  DiyElement,
  DiyTextElement,
  DiyImageElement,
  DiySceneKey,
} from '../document/types';

/**
 * Hook 入参。
 */
export type UseDiyEditorParams = {
  /** 草稿 ID。 */
  draftId?: string;
  /** 手机型号。 */
  modelName?: string;
  /** 手机品牌。 */
  brandName?: string;
};

/**
 * 变换更新参数。
 */
export type TransformPatch = Partial<DiyElement['transform']>;

export type TextStylePatch = Partial<
  Pick<DiyTextElement, 'color' | 'fontPresetKey' | 'fontFamily' | 'fontWeight' | 'fontSize'>
>;

export type ImageOutlinePatch = Required<Pick<DiyImageElement, 'outlineColor' | 'outlineWidth'>> &
  Pick<DiyImageElement, 'outlineColorSource' | 'outlineCustomColor'>;

/** 单次手势的草稿/目标身份；临时变换独立存储，不保存整份文档历史。 */
export type GestureTransaction = {
  draftId: string;
  storageSession?: number;
  elementId: string;
  scene: DiySceneKey;
};

export type ActiveTransformOverride = {
  elementId: string;
  transform: DiyElement['transform'];
  /** 文本缩放时的临时整体比例；基础字号保持不变，手势结束后再落盘。 */
  textScale?: number;
};
