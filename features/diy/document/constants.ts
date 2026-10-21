import type { DiyTextFontPreset, DiyToolKey } from './types';

/**
 * DIY 草稿 JSON 的结构版本号。
 */
export const DIY_DRAFT_SCHEMA_VERSION = 3;

/**
 * 记录当前设备已应用的 DIY 草稿结构版本。
 */
export const DIY_DRAFT_SCHEMA_STORAGE_KEY = '@keaiji/diy-v3/schema-version';

/**
 * DIY 草稿文件根目录名称。
 */
export const DIY_DRAFT_ROOT_DIR = 'diy-documents-v3';

/**
 * AsyncStorage 中用于存储草稿索引的 key。
 */
export const DIY_DRAFT_INDEX_STORAGE_KEY = '@keaiji/diy-v3/draft-index';

/**
 * AsyncStorage 中用于存储当前激活草稿 ID 的 key。
 * 用于在 app 内页面跳转时避免把整份业务状态塞进 URL。
 */
export const DIY_ACTIVE_DRAFT_STORAGE_KEY = '@keaiji/diy-v3/active-draft-id';

/**
 * DIY 逻辑画布宽度。
 * 该尺寸直接对齐设计稿手机壳展示区域。
 */
export const DIY_CANVAS_WIDTH = 220;

/** 文字多行基线之间的字号比例，编辑器与导出保持一致。 */
export const DIY_TEXT_LINE_HEIGHT_RATIO = 1.2;

/**
 * DIY 逻辑画布高度。
 */
export const DIY_CANVAS_HEIGHT = 460;

/**
 * 双层设计前景场景中，背景图的默认展示透明度。
 */
export const DIY_DEFAULT_DUAL_BACKGROUND_OPACITY = 0.5;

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
 * 图片类元素在编辑器中的最大放大倍数。
 * 允许素材覆盖手机壳并适当越界预览，但避免拉伸到屏幕外导致操作失控。
 */
export const DIY_MAX_IMAGE_ELEMENT_SCALE = 3;

/**
 * DIY 运行时综合图层预算。
 *
 * 该值按已验证的高压场景保留约 60% 的安全余量，背景与前景共享预算，
 * 避免新增图层、图片纹理和原生视图数量同时增长后影响拖拽及其他页面能力。
 */
export const DIY_MAX_TOTAL_ELEMENTS = 20;

/**
 * 选中动图（GIF / 动画 WebP）时的统一提示。
 * 编辑器与 3D 预览都不支持多帧图片，必须在选图阶段拦下。
 */
export const DIY_ANIMATED_IMAGE_UNSUPPORTED_MESSAGE = '暂不支持动图，请选择静态图片。';

export const DIY_ELEMENT_LIMIT_MESSAGE = `当前设计最多支持 ${DIY_MAX_TOTAL_ELEMENTS} 个图层，请先删除部分图层后再添加。`;

/**
 * 图片类元素允许超出手机壳编辑区的最大比例。
 */
export const DIY_IMAGE_OVERFLOW_RATIO = 1.2;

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
 * 文字元素允许的最大字号。
 */
export const DIY_MAX_TEXT_FONT_SIZE = 72;

/** 文字内容上限，按 TextInput 的 UTF-16 单元口径统计。 */
export const DIY_MAX_TEXT_LENGTH = 100;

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
export const DIY_DEFAULT_TEXT_FONT_PRESET_KEY = 'top-fun';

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
  {
    key: 'smiley-sans-oblique',
    label: '得意黑 斜体',
    previewText: '得意黑 斜体',
    commercial: true,
    fontFamily: 'SmileySans-Oblique',
    fontWeight: '400',
  },
  {
    key: 'source-han-sans-regular',
    label: '思源黑体 商用常规',
    previewText: '思源黑体 商用常规',
    commercial: true,
    fontFamily: 'SourceHanSansSC-Regular',
    fontWeight: '400',
  },
  {
    key: 'source-han-sans-bold',
    label: '思源黑体 商用粗体',
    previewText: '思源黑体 商用粗体',
    commercial: true,
    fontFamily: 'SourceHanSansSC-Bold',
    fontWeight: '700',
  },
  {
    key: 'alibaba-puhui-regular',
    label: '阿里普惠体 常规',
    previewText: '阿里普惠体 常规',
    commercial: true,
    fontFamily: 'AlibabaPuHuiTi-Regular',
    fontWeight: '400',
  },
  {
    key: 'alibaba-puhui-semibold',
    label: '阿里普惠体 中黑',
    previewText: '阿里普惠体 中黑',
    commercial: true,
    fontFamily: 'AlibabaPuHuiTi-SemiBold',
    fontWeight: '600',
  },
  {
    key: 'alimama-dao-li-ti',
    label: '阿里妈妈刀隶体',
    previewText: '阿里妈妈刀隶体',
    commercial: true,
    fontFamily: 'AlimamaDaoLiTi',
    fontWeight: '400',
  },
  {
    key: 'alimama-dongfang-da-kai',
    label: '阿里妈妈东方大楷',
    previewText: '阿里妈妈东方大楷',
    commercial: true,
    fontFamily: 'AlimamaDongFangDaKai-Regular',
    fontWeight: '400',
  },
  {
    key: 'alimama-shu-hei-ti',
    label: '阿里妈妈数黑体',
    previewText: '阿里妈妈数黑体',
    commercial: true,
    fontFamily: 'AlimamaShuHeiTi-Bold',
    fontWeight: '700',
  },
  {
    key: 'dingtalk-jinbuti',
    label: '钉钉进步体',
    previewText: '钉钉进步体',
    commercial: true,
    fontFamily: 'DingTalk-JinBuTi',
    fontWeight: '400',
  },
];

/**
 * 文字工具颜色面板预设。
 */
export const DIY_TEXT_COLOR_PRESETS = [
  '#FFFFFF',
  '#FFE863',
  '#5C85FF',
  '#69FF78',
  '#F14800',
  '#000000',
];

/** 描边面板的固定预置颜色，后续由设计师按视觉稿维护。 */
export const DIY_IMAGE_OUTLINE_COLOR_PRESETS = [
  '#FFFFFF',
  '#000000',
  '#FFFF9E',
  '#FFEFA9',
  '#FFC3A9',
  '#FFA9A9',
  '#F14800',
  '#D8FFA9',
  '#7DCF72',
  '#DDE1FF',
] as const;

/** 图片描边的离散粗细档位，0 表示关闭描边。 */
export const DIY_IMAGE_OUTLINE_WIDTH_PRESETS = [0, 2, 4, 6, 8, 10] as const;

/** 用户首次打开描边面板时的预览颜色。 */
export const DIY_DEFAULT_IMAGE_OUTLINE_COLOR = '#FFFFFF';

/** 用户首次打开描边面板时的预览粗细。 */
export const DIY_DEFAULT_IMAGE_OUTLINE_WIDTH = 4;

/** 文字描边使用逻辑画布单位，0 表示关闭，按 0.4 递进。 */
export const DIY_TEXT_OUTLINE_WIDTH_PRESETS = [0, 0.4, 0.8, 1.2, 1.6, 2] as const;
export const DIY_DEFAULT_TEXT_OUTLINE_WIDTH = 0.8;
