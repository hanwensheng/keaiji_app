import type { DiyStickerPreset, DiyToolKey } from './types';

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
 * 新增贴纸元素的默认字号。
 */
export const DIY_DEFAULT_STICKER_FONT_SIZE = 40;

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
 * 贴纸预设列表。
 * 先用 Emoji 方案承接设计稿里的贴纸能力，后续可以切换成 SVG/位图贴纸资源。
 */
export const DIY_STICKER_PRESETS: DiyStickerPreset[] = [
  { key: 'heart-red', label: '❤️', color: '#FF4D4F' },
  { key: 'sparkles-gold', label: '✨', color: '#F5A623' },
  { key: 'star-yellow', label: '⭐', color: '#FFCC00' },
  { key: 'flower-pink', label: '🌸', color: '#FF8FB2' },
  { key: 'cool-blue', label: '🌀', color: '#4A90E2' },
  { key: 'smile-yellow', label: '😊', color: '#FFB400' },
];
