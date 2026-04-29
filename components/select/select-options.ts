import type {
  SelectionOption,
  SelectionSecondaryOption,
} from '@/components/select/selection-option-page';
import type { DiyCraftMode } from '@/features/diy-editor/types';

/**
 * 选择链路统一使用的手机壳效果预览占位图。
 * 后续如果效果/材质改为真实接口图片，这里可以平滑替换。
 */
export const DEFAULT_SELECTION_PREVIEW = require('@/assets/images/gongyi-default.png');
const SELECTION_PREVIEW_ALT_PHONE = require('@/assets/images/default-phone.png');
const SELECTION_PREVIEW_ALT_ICON = require('@/assets/images/phone-icon.png');

/**
 * 选择效果页的静态效果数据。
 * 注意：底部 tab 负责切换效果项；顶部左右箭头只在当前效果项下切换预览图。
 */
export const EFFECT_OPTIONS: SelectionOption[] = [
  {
    key: 'double-cloud',
    title: '双层云悬浮',
    subtitle: '硬底软边二合一，手感舒适。全包边设计，抗震防摔，全包镜头保护。',
    image: DEFAULT_SELECTION_PREVIEW,
    previewImages: [
      DEFAULT_SELECTION_PREVIEW,
      SELECTION_PREVIEW_ALT_PHONE,
      SELECTION_PREVIEW_ALT_ICON,
    ],
  },
  {
    key: 'single-layer',
    title: '单层图',
    subtitle: '画面更利落直观，适合极简排版、单图展示和轻视觉风格。',
    image: DEFAULT_SELECTION_PREVIEW,
    previewImages: [
      SELECTION_PREVIEW_ALT_PHONE,
      DEFAULT_SELECTION_PREVIEW,
      SELECTION_PREVIEW_ALT_ICON,
    ],
  },
];

/**
 * 选择材质页的静态材质数据。
 * 注意：底部 tab 负责切换材质项；顶部左右箭头只在当前材质项下切换预览图。
 */
export const MATERIAL_OPTIONS: SelectionOption[] = [
  {
    key: 'glow-soft-shell',
    title: '琉光素肌壳',
    subtitle: '全包边设计，抗震防摔手感舒适，镜头全包保护，握持更细腻。',
    image: DEFAULT_SELECTION_PREVIEW,
    previewImages: [
      DEFAULT_SELECTION_PREVIEW,
      SELECTION_PREVIEW_ALT_ICON,
      SELECTION_PREVIEW_ALT_PHONE,
    ],
  },
  {
    key: 'matte-yarn-shell',
    title: '素纱哑光壳',
    subtitle: '轻磨砂触感更克制，整体更低调耐看，适合日常和商务通勤风格。',
    image: DEFAULT_SELECTION_PREVIEW,
    previewImages: [
      SELECTION_PREVIEW_ALT_ICON,
      DEFAULT_SELECTION_PREVIEW,
      SELECTION_PREVIEW_ALT_PHONE,
    ],
  },
];

/**
 * 材质页二级规格选项。
 */
export const MATERIAL_VARIANTS: SelectionSecondaryOption[] = [
  { key: 'mag-safe', title: '磁环' },
  { key: 'bare-shell', title: '裸壳' },
];

/**
 * 工艺入口页中的图片占位选项。
 */
export const IMAGE_OPTIONS = [
  '樱花星轨',
  '奶油云朵',
  '像素霓虹',
  '极简字母',
];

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

  return effectPreview ?? DEFAULT_SELECTION_PREVIEW;
}
