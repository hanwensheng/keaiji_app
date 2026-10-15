/** 编辑 Hook 的入参和临时事务类型；不新增持久化字段。 */
import type {
  DiyElement,
  DiyTextElement,
  DiyImageElement,
  DiyDraft,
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

/**
 * 拖拽开始时的快照数据。
 */
export type GestureSnapshot = {
  /** 操作前的草稿快照。 */
  draft: DiyDraft;
};

export type ActiveTransformOverride = {
  elementId: string;
  transform: DiyElement['transform'];
  /** 文本缩放时的临时字号；与 transform 一起展示，手势结束后再落盘。 */
  fontSize?: number;
};
