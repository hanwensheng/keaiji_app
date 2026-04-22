import type { DiyStickerPreset, DiyTextFontPreset, DiyToolKey } from './types';

/**
 * DIY 草稿 JSON 的结构版本号。
 */
export const DIY_DRAFT_SCHEMA_VERSION = 1;

/**
 * DIY 草稿文件根目录名称。
 */
export const DIY_DRAFT_ROOT_DIR = 'diy-drafts';

/**
 * AsyncStorage 中用于存储草稿索引的 key。
 */
export const DIY_DRAFT_INDEX_STORAGE_KEY = '@keaiji/diy-draft-index';

/**
 * AsyncStorage 中用于存储当前激活草稿 ID 的 key。
 * 用于在 app 内页面跳转时避免把整份业务状态塞进 URL。
 */
export const DIY_ACTIVE_DRAFT_STORAGE_KEY = '@keaiji/diy-active-draft-id';

/**
 * DIY 逻辑画布宽度。
 * 该尺寸直接对齐设计稿手机壳展示区域。
 */
export const DIY_CANVAS_WIDTH = 220;

/**
 * DIY 逻辑画布高度。
 */
export const DIY_CANVAS_HEIGHT = 460;

/**
 * 画布内元素的最小宽高。
 */
export const DIY_MIN_ELEMENT_SIZE = 36;

/**
 * 画布元素允许放大的最大倍数。
 * 图片类元素需要允许超过手机壳可视区，才能实现常见的裁切式拖拽编辑。
 */
export const DIY_MAX_ELEMENT_SCALE = 3;

/**
 * 元素拖出画布时至少保留的可视边缘。
 * 避免素材完全跑出画布后无法再选中。
 */
export const DIY_MIN_VISIBLE_EDGE = 24;

/**
 * 新图片默认允许占据的最大宽度。
 */
export const DIY_DEFAULT_IMAGE_MAX_WIDTH = 168;

/**
 * 新图片默认允许占据的最大高度。
 */
export const DIY_DEFAULT_IMAGE_MAX_HEIGHT = 260;

/**
 * 新增文字元素的默认文案。
 */
export const DIY_DEFAULT_TEXT = '点击编辑文字';

/**
 * 新增文字元素的默认字号。
 */
export const DIY_DEFAULT_TEXT_FONT_SIZE = 24;

/**
 * 文字元素允许的最小字号。
 */
export const DIY_MIN_TEXT_FONT_SIZE = 12;

/**
 * 文字元素允许的最大字号。
 */
export const DIY_MAX_TEXT_FONT_SIZE = 72;

/**
 * 文字字号每次调整的步进。
 */
export const DIY_TEXT_FONT_SIZE_STEP = 2;

/**
 * 新增文字元素的默认颜色。
 */
export const DIY_DEFAULT_TEXT_COLOR = '#222222';

/**
 * 新增文字元素的默认字体预设。
 */
export const DIY_DEFAULT_TEXT_FONT_PRESET_KEY = 'sans-medium';

/**
 * 新增贴纸元素的默认字号。
 */
export const DIY_DEFAULT_STICKER_FONT_SIZE = 40;

/**
 * 画布视口允许的最小缩放倍数。
 */
export const DIY_VIEWPORT_MIN_SCALE = 1;

/**
 * 画布视口允许的最大缩放倍数。
 */
export const DIY_VIEWPORT_MAX_SCALE = 2.5;

/**
 * 编辑器底部工具栏标签。
 */
export const DIY_TOOL_LABELS: Record<DiyToolKey, string> = {
  image: '图片',
  cutout: '抠图',
  text: '文字',
  sticker: '贴纸',
  layers: '图层',
};

/**
 * 文字工具的字体预设。
 * 当前优先使用 iOS/React Native 常见字体族，避免因为缺少资源导致直接崩溃。
 */
export const DIY_TEXT_FONT_PRESETS: DiyTextFontPreset[] = [
  {
    key: 'top-fun',
    label: 'Top Fun',
    previewText: 'Top Fun',
    fontFamily: 'Georgia',
    fontWeight: '700',
  },
  {
    key: 'win-top',
    label: 'Win Top',
    previewText: 'Win Top',
    fontFamily: 'Times New Roman',
    fontWeight: '700',
  },
  {
    key: 'serif-regular',
    label: '思源宋体 常规',
    previewText: '思源宋体 常规',
    fontFamily: 'Times New Roman',
    fontWeight: '400',
  },
  {
    key: 'serif-medium',
    label: '思源宋体 中粗',
    previewText: '思源宋体 中粗',
    fontFamily: 'Times New Roman',
    fontWeight: '600',
  },
  {
    key: 'sans-medium',
    label: '思源黑体 中黑',
    previewText: '思源黑体 中黑',
    fontFamily: 'Avenir Next',
    fontWeight: '600',
  },
  {
    key: 'mono-bold',
    label: 'Mono Bold',
    previewText: 'Mono Bold',
    fontFamily: 'Courier New',
    fontWeight: '700',
  },
];

/**
 * 文字工具颜色面板预设。
 */
export const DIY_TEXT_COLOR_PRESETS = [
  '#FFFFFF',
  '#D8D8D8',
  '#9C9C9C',
  '#4A4A4A',
  '#000000',
  '#F2D4D2',
  '#E79B8F',
  '#DD7F72',
  '#D85C57',
  '#D93E4A',
  '#9A52A0',
  '#A866B6',
  '#B681C2',
  '#C9AFE0',
];

/**
 * 贴纸预设列表。
 * 先用 Emoji 方案承接设计稿里的贴纸能力，后续可以切换成 SVG/位图贴纸资源。
 */
export const DIY_STICKER_PRESETS: DiyStickerPreset[] = [
  { key: 'tab-label', styleKey: 'tab', styleLabel: 'Tab', label: '🏷️', color: '#222222' },
  { key: 'tab-ticket', styleKey: 'tab', styleLabel: 'Tab', label: '🎟️', color: '#222222' },
  { key: 'heart-red', styleKey: 'cute', styleLabel: '可爱', label: '❤️', color: '#FF4D4F' },
  { key: 'sparkles-gold', styleKey: 'cute', styleLabel: '可爱', label: '✨', color: '#F5A623' },
  { key: 'star-yellow', styleKey: 'cute', styleLabel: '可爱', label: '⭐', color: '#FFCC00' },
  { key: 'flower-pink', styleKey: 'cute', styleLabel: '可爱', label: '🌸', color: '#FF8FB2' },
  { key: 'smile-yellow', styleKey: 'cute', styleLabel: '可爱', label: '😊', color: '#FFB400' },
  { key: 'cool-blue', styleKey: 'trendy', styleLabel: '潮流', label: '🌀', color: '#4A90E2' },
];
