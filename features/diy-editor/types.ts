/**
 * DIY 编辑器场景标识。
 */
export type DiySceneKey = 'background' | 'foreground';

/**
 * DIY 工艺模式。
 */
export type DiyCraftMode = 'single' | 'dual';

/**
 * DIY 编辑器工具栏类型。
 */
export type DiyToolKey = 'image' | 'cutout' | 'text' | 'sticker' | 'layers';

/**
 * DIY 元素类型。
 */
export type DiyElementType = 'image' | 'cutout' | 'text' | 'sticker';

/**
 * 基础变换信息，全部使用设计区逻辑坐标。
 */
export type DiyElementTransform = {
  /** 元素左上角 X 坐标。 */
  x: number;
  /** 元素左上角 Y 坐标。 */
  y: number;
  /** 元素逻辑宽度。 */
  width: number;
  /** 元素逻辑高度。 */
  height: number;
  /** 元素旋转角度。 */
  rotation: number;
  /** 是否水平翻转。 */
  flipX?: boolean;
  /** 是否垂直翻转。 */
  flipY?: boolean;
};

/**
 * 文字字体预设 key。
 */
export type DiyTextFontPresetKey =
  | 'top-fun'
  | 'win-top'
  | 'serif-regular'
  | 'serif-medium'
  | 'sans-medium'
  | 'mono-bold'
  | 'smiley-sans-oblique'
  | 'source-han-sans-regular'
  | 'source-han-sans-bold'
  | 'alibaba-puhui-regular'
  | 'alibaba-puhui-semibold'
  | 'alimama-dao-li-ti'
  | 'alimama-dongfang-da-kai'
  | 'alimama-shu-hei-ti'
  | 'dingtalk-jinbuti';

/**
 * 字重类型。
 */
export type DiyFontWeight = '400' | '500' | '600' | '700';

/**
 * 草稿素材资产类型。
 * 用于区分普通编辑图片与 AI 抠图结果，便于图库面板与结果确认链路复用。
 */
export type DiyDraftAssetKind = 'editor-image' | 'cutout-result';

/**
 * 草稿内的素材资产。
 */
export type DiyDraftAsset = {
  /** 资产唯一 ID。 */
  id: string;
  /** 资产文件名。 */
  fileName: string;
  /** 资产本地 URI。 */
  uri: string;
  /** 资产 MIME 类型。 */
  mimeType?: string | null;
  /** 资产宽度。 */
  width: number;
  /** 资产高度。 */
  height: number;
  /** 资产来源。 */
  source: 'picker' | 'bundle' | 'generated';
  /** 资产类型。 */
  kind: DiyDraftAssetKind;
  /** 若是衍生图，记录其来源资产 ID。 */
  derivedFromAssetId?: string;
  /** 远端抠图记录主键。 */
  remoteId?: string;
  /** 远端抠图图片地址。 */
  remoteUri?: string;
  /** 资产创建时间。 */
  createdAt: string;
};

/**
 * 画布元素基类。
 */
export type DiyBaseElement = {
  /** 元素唯一 ID。 */
  id: string;
  /** 元素类型。 */
  type: DiyElementType;
  /** 所属场景。 */
  scene: DiySceneKey;
  /** 业务展示名称。 */
  name: string;
  /** 元素不透明度。 */
  opacity: number;
  /** 图层顺序。 */
  zIndex: number;
  /** 是否锁定。 */
  locked: boolean;
  /** 是否显示。 */
  visible: boolean;
  /** 元素变换信息。 */
  transform: DiyElementTransform;
  /** 创建时间。 */
  createdAt: string;
  /** 更新时间。 */
  updatedAt: string;
};

/**
 * 图片/抠图元素。
 */
export type DiyImageElement = DiyBaseElement & {
  /** 图片或抠图元素。 */
  type: 'image' | 'cutout';
  /** 关联素材资产 ID。 */
  assetId: string;
  /** 图片填充模式。 */
  contentMode: 'cover' | 'contain';
};

/**
 * 文字元素。
 */
export type DiyTextElement = DiyBaseElement & {
  /** 元素类型。 */
  type: 'text';
  /** 文字内容。 */
  text: string;
  /** 文字颜色。 */
  color: string;
  /** 字号。 */
  fontSize: number;
  /** 字重。 */
  fontWeight: DiyFontWeight;
  /** 字体预设 key。 */
  fontPresetKey: DiyTextFontPresetKey;
  /** 字体族。 */
  fontFamily?: string;
  /** 对齐方式。 */
  align: 'left' | 'center' | 'right';
};

/**
 * 贴纸元素。
 */
export type DiyStickerElement = DiyBaseElement & {
  /** 元素类型。 */
  type: 'sticker';
  /** 贴纸唯一 key。 */
  stickerKey: string;
  /** 贴纸名称。 */
  label: string;
  /** 贴纸远端图片地址。 */
  imageUri?: string;
  /** 贴纸颜色。 */
  color: string;
  /** 贴纸字号。 */
  fontSize: number;
};

/**
 * DIY 可编辑元素联合类型。
 */
export type DiyElement = DiyImageElement | DiyTextElement | DiyStickerElement;

/**
 * 单个场景的数据结构。
 */
export type DiyScene = {
  /** 场景标识。 */
  key: DiySceneKey;
  /** 背景透明度。 */
  backgroundOpacity: number;
  /** 当前场景所有元素。 */
  elements: DiyElement[];
};

/**
 * 商品选择摘要。
 */
export type DiyDraftProduct = {
  /** 手机品牌 ID。 */
  brandId?: string;
  /** 手机品牌。 */
  brandName?: string;
  /** 手机品牌 Logo。 */
  brandLogoUri?: string;
  /** 手机型号 ID。 */
  modelId?: string;
  /** 手机型号。 */
  modelName: string;
  /** 旧版手机壳底图，保留兼容。 */
  caseBaseImageUri?: string;
  /** 手机真图/背图，用于编辑器底层和 3D 模型 base 贴图。 */
  caseBackImageUri?: string;
  /** 手机壳材质图，来自壳材质接口 caseImg，固定覆盖在机型图上方。 */
  caseMaterialImageUri?: string;
  /** 手机壳线稿透明图，用于标识可编辑区域，显示在底图和用户图层之间。 */
  caseLineImageUri?: string;
  /** 手机壳遮罩透明图，用于遮挡镜头等不可编辑区域，显示在最顶层。 */
  caseMaskImageUri?: string;
  /** 手机壳 GLB 模型地址，用于预览和详情。 */
  caseModelGlbUri?: string;
  /** 工艺模式。 */
  craftMode: DiyCraftMode;
  /** 效果 key。 */
  effectKey?: string;
  /** 效果 ID。 */
  effectId?: string;
  /** 效果文案。 */
  effectLabel?: string;
  /** 效果价格。 */
  effectPrice?: number;
  /** 材质 key。 */
  materialKey?: string;
  /** 材质 ID。 */
  materialId?: string;
  /** 材质文案。 */
  materialLabel?: string;
  /** 材质基础价格。 */
  materialCasePrice?: number;
  /** 磁环价格。 */
  materialRingPrice?: number;
  /** 当前规格下材质总价。 */
  materialPrice?: number;
  /** 材质规格 key。 */
  materialVariantKey?: string;
  /** 材质规格文案。 */
  materialVariantLabel?: string;
};

/**
 * 编辑器摘要，用于工艺页卡片回填。
 */
export type DiyDraftSummary = {
  /** 是否已完成效果选择。 */
  hasEffectSelection: boolean;
  /** 是否已完成材质选择。 */
  hasMaterialSelection: boolean;
  /** 是否已有任意画布内容。 */
  hasEditorContent: boolean;
  /** 是否已有背景图内容。 */
  hasBackgroundContent: boolean;
  /** 是否已有前景图内容。 */
  hasForegroundContent: boolean;
  /** 最近编辑场景。 */
  lastEditedScene: DiySceneKey;
  /** 双层设计在预览中使用的背景层透明度。 */
  backgroundLayerOpacity?: number;
  /** 工艺页第三步预览图。 */
  coverPreviewUri?: string;
  /** 最终导出的合成图 URI。 */
  renderedPreviewUri?: string;
  /** 最终导出的合成图远端地址。 */
  renderedPreviewRemoteUri?: string;
  /** 下单用印刷图 1 本地 URI。单层为最终印刷图；双层为背景图。 */
  printImg1Uri?: string;
  /** 下单用印刷图 1 远端地址。 */
  printImg1RemoteUri?: string;
  /** 下单用印刷图 2 本地 URI。双层为前景图。 */
  printImg2Uri?: string;
  /** 下单用印刷图 2 远端地址。 */
  printImg2RemoteUri?: string;
};

/**
 * 本地草稿索引项。
 */
export type DiyDraftIndexItem = {
  /** 草稿 ID。 */
  draftId: string;
  /** 手机品牌。 */
  brandName?: string;
  /** 手机品牌 Logo。 */
  brandLogoUri?: string;
  /** 手机型号。 */
  modelName: string;
  /** 最近更新时间。 */
  updatedAt: string;
  /** 草稿状态。 */
  status: 'editing' | 'ready';
  /** 是否已有画布内容。 */
  hasEditorContent: boolean;
  /** 预览图 URI。 */
  coverPreviewUri?: string;
};

/**
 * DIY 编辑器草稿对象。
 */
export type DiyDraft = {
  /** 数据结构版本。 */
  schemaVersion: number;
  /** 草稿唯一 ID。 */
  draftId: string;
  /** 草稿创建时间。 */
  createdAt: string;
  /** 草稿更新时间。 */
  updatedAt: string;
  /** 草稿状态。 */
  status: 'editing' | 'ready';
  /** 商品信息。 */
  product: DiyDraftProduct;
  /** 当前激活场景。 */
  activeScene: DiySceneKey;
  /** 画布场景集合。 */
  scenes: Record<DiySceneKey, DiyScene>;
  /** 资产列表。 */
  assets: DiyDraftAsset[];
  /** 最近一次导出的合成图。 */
  renderedPreviewUri?: string;
  /** 最近一次导出的合成图远端地址。 */
  renderedPreviewRemoteUri?: string;
  /** 下单用印刷图 1 本地 URI。单层为最终印刷图；双层为背景图。 */
  printImg1Uri?: string;
  /** 下单用印刷图 1 远端地址。 */
  printImg1RemoteUri?: string;
  /** 下单用印刷图 2 本地 URI。双层为前景图。 */
  printImg2Uri?: string;
  /** 下单用印刷图 2 远端地址。 */
  printImg2RemoteUri?: string;
  /** 订单展示用最终 GLB 的远端地址，已包含当前前后景贴图。 */
  showModelUri?: string;
  /** 用于避免将旧设计的异步导出结果回写到已更新草稿。 */
  showModelSignature?: string;
  /** 已导出的订单展示 GLB 本地临时文件，等待下单时上传。 */
  showModelLocalUri?: string;
  /** 本地 GLB 对应的设计签名，设计变化后不可复用。 */
  showModelLocalSignature?: string;
  /** 工厂 TIFF 本地合成状态。 */
  factoryTifStatus?: 'idle' | 'generating' | 'ready' | 'failed';
  /** 工厂 TIFF 本地 URI。 */
  factoryTifUri?: string;
  /** 工厂 TIFF 最近生成时间。 */
  factoryTifGeneratedAt?: string;
  /** 工厂 TIFF 模板 key。 */
  factoryTifTemplateKey?: string;
  /** 工厂 TIFF 最近失败原因。 */
  factoryTifError?: string;
  /** 等待用户确认是否添加到画布的抠图结果资产 ID。 */
  pendingCutoutAssetId?: string;
  /** 等待确认抠图结果应插入的目标场景。 */
  pendingCutoutSceneKey?: DiySceneKey;
  /** 草稿摘要。 */
  summary: DiyDraftSummary;
};

/**
 * 面板内可直接插入的贴纸预设。
 */
export type DiyStickerPreset = {
  /** 贴纸唯一 key。 */
  key: string;
  /** 风格分组 key。 */
  styleKey?: string;
  /** 风格分组文案。 */
  styleLabel?: string;
  /** 风格分组图片。 */
  styleImageUri?: string;
  /** 风格分组图片本地缓存地址。 */
  cachedStyleImageUri?: string;
  /** 展示名称。 */
  label: string;
  /** 贴纸远端图片地址。 */
  imageUri: string;
  /** 贴纸图片本地缓存地址。 */
  cachedImageUri?: string;
  /** 贴纸颜色。 */
  color: string;
};

/**
 * 文字字体预设。
 */
export type DiyTextFontPreset = {
  /** 预设唯一 key。 */
  key: DiyTextFontPresetKey;
  /** 展示文案。 */
  label: string;
  /** 预览文案。 */
  previewText: string;
  /** 是否为商用字体。 */
  commercial?: boolean;
  /** 字体族。 */
  fontFamily?: string;
  /** 字重。 */
  fontWeight: DiyFontWeight;
};

/**
 * 编辑器会话内的 UI 状态。
 */
export type DiyEditorUiState = {
  /** 当前选中的元素 ID。 */
  selectedElementId?: string;
  /** 当前打开的工具面板。 */
  activeTool: DiyToolKey | null;
  /** 是否显示预览层。 */
  previewVisible: boolean;
};
