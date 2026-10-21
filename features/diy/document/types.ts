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
export type DiyTextFontPresetKey = string;

/**
 * 字重类型。
 */
export type DiyFontWeight = '250' | '300' | '350' | '400' | '500' | '600' | '700' | '900';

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
  /** 草稿目录内的受控预览 PNG；缺失时显示回退原图，印刷与抠图始终读取 uri。 */
  previewUri?: string;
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
 * 图片与文字共用的描边样式。
 */
export type DiyOutlineStyle = {
  /** 描边颜色；未设置时不显示描边。 */
  outlineColor?: string;
  /** 用户通过取色器确认的描边颜色，用于再次编辑时恢复颜色项顺序。 */
  outlineCustomColor?: string;
  /** 当前描边色来自自定义项还是预置项，用于恢复唯一选中态。 */
  outlineColorSource?: 'custom' | 'preset';
  /** 描边粗细，使用逻辑画布坐标。 */
  outlineWidth?: number;
};

/** 图片/抠图元素。 */
export type DiyImageElement = DiyBaseElement & DiyOutlineStyle & {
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
export type DiyTextElement = DiyBaseElement & DiyOutlineStyle & {
  /** 元素类型。 */
  type: 'text';
  /** 文字内容。 */
  text: string;
  /** 文字颜色。 */
  color: string;
  /** 字号。 */
  fontSize: number;
  /** 文本框缩放比例；基础字号保持不变，渲染时按该比例整体缩放。 */
  textScale?: number;
  /** 文本布局在 textScale=1 时的基准尺寸；缩放手势始终相对该尺寸计算。 */
  textBaseWidth?: number;
  textBaseHeight?: number;
  /** 字重。 */
  fontWeight: DiyFontWeight;
  /** 字体预设 key。 */
  fontPresetKey: DiyTextFontPresetKey;
  /** 字体族。 */
  fontFamily?: string;
  /** 对齐方式。 */
  align: 'left' | 'center' | 'right';
  /** 自动宽度随内容变化；fixed 表示用户已手动调整过文本框宽度。 */
  boxMode?: 'auto' | 'fixed';
  /** 已确认的显示行，保留自动换行结果供 SVG/预览复用。 */
  layoutLines?: string[];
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
 * 机型颜色变体(modelImgList 项)，用于 DIY 编辑器颜色轮播与整套资源切换。
 */
export type DiyDraftColorVariant = {
  /** 远端变体 pkId。 */
  id: string;
  /** 变体颜色值(十六进制)，用于轮播指示圆点。 */
  color?: string;
  /** 变体底图(modelImg)。 */
  baseImageUri?: string;
  /** 变体镜头编辑图(modelEditImg)。 */
  maskImageUri?: string;
  /** 变体 3D 模型地址(modelLink3d)。 */
  modelGlbUri?: string;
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
  /** 机型颜色变体列表(modelImgList)；非空时优先于顶层单图字段。 */
  colorVariants?: DiyDraftColorVariant[];
  /** 当前选中的颜色变体 pkId；为空时沿用顶层单图字段。 */
  activeColorVariantId?: string;
  /** 机型资源未提供独立背板图时使用的当前底图。 */
  caseBaseImageUri?: string;
  /** modelImg 真机图，用于最终合成底图和 3D 模型 base 贴图。 */
  caseBackImageUri?: string;
  /** 手机壳材质图，来自壳材质接口 caseImg，固定覆盖在机型图上方。 */
  caseMaterialImageUri?: string;
  /** modelDrawImg 线稿图，用于精调页标识并识别壳体内侧可编辑边界。 */
  caseLineImageUri?: string;
  /** modelRingImg 磁环线稿；单层位于设计图上方，双层位于背景和前景之间。 */
  caseRingImageUri?: string;
  /** modelCutterImg 机型定位图，仅用于下单支付时工厂印刷图合成，不参与编辑画布渲染。 */
  caseKnifeImageUri?: string;
  /** modelCutterRingImg 机型带磁环定位图，仅在选择"带磁环"时的前景合成使用。 */
  caseKnifeRingImageUri?: string;
  /** modelEditImg 镜头编辑图，用于最终合成时遮挡镜头等不可编辑区域。 */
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
  /** 展示专用透明纹理；单层使用前景，双层使用背景和前景。 */
  previewBackgroundTextureUri?: string;
  previewForegroundTextureUri?: string;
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
 * v3 文件/AsyncStorage 的平铺 JSON DTO，仅由存储与 mapping 边界使用。
 * 编辑器、页面、订单和工厂运行时统一使用 DiyDocument / DiyDraft。
 */
export type DiyUploadedImage = {
  accountScope: string;
  localUri: string;
  exportVersion: string;
  remoteUri: string;
};

export type DiyStoredDraft = {
  /** 与绘制输入及渲染器版本绑定；旧草稿缺省时重新生成一次。 */
  printExportVersion?: string;
  previewExportVersion?: string;
  /** 按账号、用途及本地文件版本绑定的已成功上传结果。 */
  uploadedImages?: Partial<Record<'preview' | 'print1' | 'print2', DiyUploadedImage>>;

  /** 展示纹理独立于高清印刷图，旧草稿可缺省。 */
  previewBackgroundTextureUri?: string;
  previewForegroundTextureUri?: string;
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
  /** 工厂 TIFF 本地合成状态(已废弃,保留字段兼容历史草稿)。 */
  factoryTifStatus?: 'idle' | 'generating' | 'ready' | 'failed';
  /** 工厂 TIFF 本地 URI(已废弃,保留字段兼容历史草稿)。 */
  factoryTifUri?: string;
  /** 工厂 TIFF 最近生成时间(已废弃,保留字段兼容历史草稿)。 */
  factoryTifGeneratedAt?: string;
  /** 工厂 TIFF 模板 key(已废弃,保留字段兼容历史草稿)。 */
  factoryTifTemplateKey?: string;
  /** 工厂 TIFF 最近失败原因(已废弃,保留字段兼容历史草稿)。 */
  factoryTifError?: string;
  /** 工厂合成图本地生成状态(出血+居中叠加定位图,下单支付时触发)。 */
  factoryCompositeStatus?: 'idle' | 'generating' | 'ready' | 'failed';
  /** 工厂合成图 1 本地 URI(单层为最终合成图;双层为背景层)。 */
  factoryCompositeImg1Uri?: string;
  /** 工厂合成图 2 本地 URI(双层为前景层)。 */
  factoryCompositeImg2Uri?: string;
  /** 工厂合成图最近生成时间。 */
  factoryCompositeGeneratedAt?: string;
  /** 工厂合成图最近失败原因。 */
  factoryCompositeError?: string;
  /** 等待用户确认是否添加到画布的抠图结果资产 ID。 */
  pendingCutoutAssetId?: string;
  /** 等待确认抠图结果应插入的目标场景。 */
  pendingCutoutSceneKey?: DiySceneKey;
  /** 草稿摘要。 */
  summary: DiyDraftSummary;
};

/** 导出、印刷图和工厂合成结果的嵌套契约；存储层平铺在 DiyStoredDraft。 */
export type DiyExportResult = {
  /** 与绘制输入及渲染器版本绑定；旧草稿缺省时重新生成一次。 */
  printExportVersion?: string;
  previewExportVersion?: string;
  /** 按账号、用途及本地文件版本绑定的已成功上传结果。 */
  uploadedImages?: Partial<Record<'preview' | 'print1' | 'print2', DiyUploadedImage>>;

  previewBackgroundTextureUri?: string;
  previewForegroundTextureUri?: string;
  renderedPreviewUri?: string;
  renderedPreviewRemoteUri?: string;
  printImg1Uri?: string;
  printImg1RemoteUri?: string;
  printImg2Uri?: string;
  printImg2RemoteUri?: string;
  factoryTifStatus?: DiyStoredDraft['factoryTifStatus'];
  factoryTifUri?: string;
  factoryTifGeneratedAt?: string;
  factoryTifTemplateKey?: string;
  factoryTifError?: string;
  factoryCompositeStatus?: DiyStoredDraft['factoryCompositeStatus'];
  factoryCompositeImg1Uri?: string;
  factoryCompositeImg2Uri?: string;
  factoryCompositeGeneratedAt?: string;
  factoryCompositeError?: string;
};

/** 唯一运行时领域事实；持久化边界通过 mapping.ts 与平铺 DiyStoredDraft 往返。 */
export type DiyDocument = Omit<DiyStoredDraft, keyof DiyExportResult> & {
  /** 仅当前进程使用；账号切换后旧快照不可再保存。 */
  storageSession?: number;
  exports: DiyExportResult;
};

/** 保留业务草稿命名；运行时与 DiyDocument 为同一类型，无第二份状态。 */
export type DiyDraft = DiyDocument;

export type DiyDocumentSummary = DiyDraftSummary;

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
