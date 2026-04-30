import type {
  SelectionOption,
  SelectionSecondaryOption,
} from '@/components/select/selection-option-page';
import type { DiyCraftMode } from '@/features/diy-editor/types';

export const EFFECT_OPTIONS: SelectionOption[] = [];

export const MATERIAL_OPTIONS: SelectionOption[] = [];

/**
 * 材质页二级规格选项。
 */
export const MATERIAL_VARIANTS: SelectionSecondaryOption[] = [
  { key: 'mag-safe', title: '磁环' },
  { key: 'bare-shell', title: '裸壳' },
];

export const IMAGE_OPTIONS: string[] = [];

/**
 * 根据 key 获取选项标题。
 */
export function getOptionTitleByKey(options: SelectionOption[], key?: string | null) {
  return options.find((item) => item.key === key)?.title;
}

/**
 * 根据 key 获取二级规格标题。
 */
export function getSecondaryTitleByKey(
  options: SelectionSecondaryOption[],
  key?: string | null
) {
  return options.find((item) => item.key === key)?.title;
}

/**
 * 根据效果选项推断当前 DIY 工艺模式。
 * 双层云悬浮走双层编辑器，其余效果默认走单层编辑器。
 */
export function resolveCraftModeByEffectKey(effectKey?: string | null): DiyCraftMode {
  return effectKey === 'double-cloud' ? 'dual' : 'single';
}

/**
 * 根据效果 key 和效果标题推断当前 DIY 工艺模式。
 * 兼容动态效果接口：若 key 非固定值，则通过标题关键字兜底识别双层模式。
 */
export function resolveCraftModeByEffect(params: {
  effectKey?: string | null;
  effectLabel?: string | null;
}): DiyCraftMode {
  if (resolveCraftModeByEffectKey(params.effectKey) === 'dual') {
    return 'dual';
  }

  const normalizedLabel = params.effectLabel?.trim() ?? '';
  return normalizedLabel.includes('双层') ? 'dual' : 'single';
}

/**
 * 根据效果和材质选择结果，解析当前应该展示的手机壳预览图。
 * 设计稿里的 DIY 手机壳展示，理论上应承接前两步的选中结果。
 */
export function getCraftPreviewSource(params: {
  effectKey?: string | null;
  materialKey?: string | null;
}) {
  const materialPreview = MATERIAL_OPTIONS.find((item) => item.key === params.materialKey)?.image;

  if (materialPreview) {
    return materialPreview;
  }

  const effectPreview = EFFECT_OPTIONS.find((item) => item.key === params.effectKey)?.image;

  return effectPreview;
}
