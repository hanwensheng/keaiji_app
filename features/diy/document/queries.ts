import {
  DIY_CANVAS_HEIGHT,
  DIY_CANVAS_WIDTH,
  DIY_DEFAULT_DUAL_BACKGROUND_OPACITY,
  DIY_DEFAULT_IMAGE_MAX_HEIGHT,
  DIY_DEFAULT_IMAGE_MAX_WIDTH,
  DIY_DEFAULT_STICKER_FONT_SIZE,
  DIY_DEFAULT_TEXT,
  DIY_DEFAULT_TEXT_COLOR,
  DIY_DEFAULT_TEXT_FONT_SIZE,
  DIY_DEFAULT_TEXT_FONT_PRESET_KEY,
  DIY_DRAFT_SCHEMA_VERSION,
  DIY_TEXT_FONT_PRESETS,
} from './constants';
import { createDiyTextLayout, limitDiyTextLength } from './text-layout';
import type {
  DiyCraftMode,
  DiyDraft,
  DiyDraftColorVariant,
  DiyDraftSummary,
  DiyElement,
  DiyElementType,
  DiyScene,
  DiySceneKey,
  DiyStickerPreset,
  DiyTextElement,
} from './types';

/**
 * 将数值限制在给定区间内。
 */
export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/**
 * 生成 DIY 相关唯一 ID。
 */
export function createDiyId(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 获取当前 ISO 时间字符串。
 */
export function createNowIsoString() {
  return new Date().toISOString();
}

/**
 * 创建一个空场景。
 */
export function createEmptyScene(key: DiySceneKey): DiyScene {
  return {
    key,
    backgroundOpacity: 1,
    elements: [],
  };
}

/**
 * 获取场景中从底到顶的元素列表。
 *
 * 数组顺序是唯一图层顺序。
 */
export function getSortedElements(scene: DiyScene) {
  return scene.elements;
}

/**
 * 为旧草稿补齐文字缩放基准。早期版本只保存了被最小尺寸截断后的文本框，
 * 无法恢复真实基准尺寸；统一从当前文本框重新开始，避免旧的累积字号污染新算法。
 */
export function normalizeDiyTextScale(draft: DiyDraft) {
  for (const sceneKey of ['background', 'foreground'] as const) {
    for (const element of draft.scenes[sceneKey].elements) {
      if (element.type !== 'text') continue;
      if (
        Number.isFinite(element.textBaseWidth) &&
        element.textBaseWidth! > 0 &&
        Number.isFinite(element.textBaseHeight) &&
        element.textBaseHeight! > 0
      ) {
        continue;
      }
      element.textScale = 1;
      element.textBaseWidth = element.transform.width;
      element.textBaseHeight = element.transform.height;
    }
  }
  return draft;
}

/**
 * 画布原生命中目标按绘制的底→顶顺序排列，混合图片/文字，不按类型或选中状态重排。
 * 仅保留可见且属于当前活动场景的元素；锁定元素仍可选中，手势禁用由宿主处理。
 * 未提供活动场景时是静态展示/导出，不能创建编辑命中目标。
 */
export function getDiyCanvasHitElements({
  backgroundElements, foregroundElements, interactiveSceneKey,
  showBackgroundLayer, showForegroundLayer,
}: {
  backgroundElements: DiyElement[];
  foregroundElements: DiyElement[];
  interactiveSceneKey?: DiySceneKey;
  showBackgroundLayer: boolean;
  showForegroundLayer: boolean;
}) {
  if (!interactiveSceneKey) return [];
  return [
    ...(showBackgroundLayer ? backgroundElements : []),
    ...(showForegroundLayer ? foregroundElements : []),
  ].filter((element) => element.visible && element.scene === interactiveSceneKey);
}

/**
 * 几何命中回退：按视觉上的顶层优先，在旋转矩形内查找元素。
 * 该查询不依赖 React Native，供画布在原生 Pressable 首次命中不稳定时切换。
 */
export function hitTestDiyCanvasElement(
  elements: DiyElement[],
  point: { x: number; y: number },
) {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return undefined;
  for (let index = elements.length - 1; index >= 0; index -= 1) {
    const element = elements[index];
    if (!element.visible) continue;
    const { x, y, width, height, rotation = 0 } = element.transform;
    if (width <= 0 || height <= 0) continue;
    const centerX = x + width / 2;
    const centerY = y + height / 2;
    const radians = (-rotation * Math.PI) / 180;
    const dx = point.x - centerX;
    const dy = point.y - centerY;
    const localX = dx * Math.cos(radians) - dy * Math.sin(radians);
    const localY = dx * Math.sin(radians) + dy * Math.cos(radians);
    if (Math.abs(localX) <= width / 2 && Math.abs(localY) <= height / 2) {
      return element;
    }
  }
  return undefined;
}

/**
 * 统计设计中的全部图层。
 * 双层设计共享一个预算，隐藏图层也计入，避免通过隐藏图层绕过内存上限。
 */
export function getDiyElementCount(draft: DiyDraft) {
  return draft.scenes.background.elements.length + draft.scenes.foreground.elements.length;
}

/**
 * 判断草稿是否还能新增一个图层。
 */
export function canAddDiyElement(draft: DiyDraft, maxElements: number) {
  return getDiyElementCount(draft) < maxElements;
}

/**
 * 磁环只在目标设计场景存在可见 DIY 元素时作为预览层显示。
 * 单层设计内容位于 foreground，双层设计以 background 作为前提。
 */
export function shouldShowDiyRingLayer(draft?: DiyDraft | null) {
  if (
    !draft?.product.caseRingImageUri ||
    draft.product.materialVariantKey?.toLowerCase() !== 'mag-safe'
  ) {
    return false;
  }

  const ringTargetScene = draft.product.craftMode === 'dual' ? 'background' : 'foreground';
  return draft.scenes[ringTargetScene].elements.some((element) => element.visible);
}

/**
 * 判断 DIY 设计是否具备打开 360 预览所需的背景内容。
 * 单层设计的主印刷图存放在 foreground 场景；双层设计则必须先完成 background 场景。
 */
export function hasRequiredDiyPreviewBackground(
  craftMode: DiyCraftMode | undefined,
  content: Pick<DiyDraftSummary, 'hasBackgroundContent' | 'hasForegroundContent'>
) {
  return craftMode === 'dual'
    ? content.hasBackgroundContent
    : content.hasForegroundContent;
}

/**
 * 在场景中替换指定元素。
 */
export function replaceSceneElement(
  scene: DiyScene,
  elementId: string,
  updater: (element: DiyElement) => DiyElement
): DiyScene {
  return {
    ...scene,
    elements: scene.elements.map((item) => (item.id === elementId ? updater(item) : item)),
  };
}

/**
 * 从场景中删除指定元素。
 */
export function removeSceneElement(scene: DiyScene, elementId: string): DiyScene {
  return {
    ...scene,
    elements: scene.elements.filter((item) => item.id !== elementId),
  };
}

/**
 * 调整元素图层顺序。
 */
export function moveSceneElementLayer(
  scene: DiyScene,
  elementId: string,
  direction: 'up' | 'down'
): DiyScene {
  const currentIndex = scene.elements.findIndex((item) => item.id === elementId);

  if (currentIndex < 0) {
    return scene;
  }

  const targetIndex =
    direction === 'up'
      ? clamp(currentIndex + 1, 0, scene.elements.length - 1)
      : clamp(currentIndex - 1, 0, scene.elements.length - 1);

  if (targetIndex === currentIndex) {
    return scene;
  }

  const reordered = [...scene.elements];
  const [currentItem] = reordered.splice(currentIndex, 1);
  reordered.splice(targetIndex, 0, currentItem);

  return {
    ...scene,
    elements: reordered,
  };
}

/**
 * 计算图片元素进入画布后的默认尺寸。
 */
export function calculateAssetFitSize(width: number, height: number) {
  const safeWidth = width || DIY_DEFAULT_IMAGE_MAX_WIDTH;
  const safeHeight = height || DIY_DEFAULT_IMAGE_MAX_HEIGHT;
  const scale = Math.min(
    DIY_DEFAULT_IMAGE_MAX_WIDTH / safeWidth,
    DIY_DEFAULT_IMAGE_MAX_HEIGHT / safeHeight,
    1
  );

  return {
    width: Math.round(safeWidth * scale),
    height: Math.round(safeHeight * scale),
  };
}

/**
 * 计算让元素在画布中居中的位置。
 */
export function getCenteredTransform(width: number, height: number) {
  return {
    x: Math.round((DIY_CANVAS_WIDTH - width) / 2),
    y: Math.round((DIY_CANVAS_HEIGHT - height) / 2),
    width,
    height,
    rotation: 0,
    flipX: false,
    flipY: false,
  };
}

/**
 * 将元素直接移动到图层最顶或最底。
 */
export function moveSceneElementToEdge(
  scene: DiyScene,
  elementId: string,
  edge: 'front' | 'back'
): DiyScene {
  const currentIndex = scene.elements.findIndex((item) => item.id === elementId);

  if (currentIndex < 0) {
    return scene;
  }

  if (
    (edge === 'front' && currentIndex === scene.elements.length - 1) ||
    (edge === 'back' && currentIndex === 0)
  ) {
    return scene;
  }

  const reordered = [...scene.elements];
  const [currentItem] = reordered.splice(currentIndex, 1);
  reordered.splice(edge === 'front' ? reordered.length : 0, 0, currentItem);

  return {
    ...scene,
    elements: reordered,
  };
}

/**
 * 创建图片或抠图元素。
 */
export function createImageLikeElement(params: {
  type: Extract<DiyElementType, 'image' | 'cutout'>;
  scene: DiySceneKey;
  name: string;
  assetId: string;
  width: number;
  height: number;
}): DiyElement {
  const now = createNowIsoString();
  // 保持“所见即所得”：新元素 contain 居中，由用户自行调整大小；
  // 合成图忠实反映画布内容，未铺满的区域以空白/透明代替。
  const fitSize = calculateAssetFitSize(params.width, params.height);

  return {
    id: createDiyId(params.type),
    type: params.type,
    scene: params.scene,
    name: params.name,
    assetId: params.assetId,
    opacity: 1,
    locked: false,
    visible: true,
    contentMode: 'contain',
    transform: getCenteredTransform(fitSize.width, fitSize.height),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * 创建文字元素。
 */
export function createTextElement(
  scene: DiySceneKey,
  text = DIY_DEFAULT_TEXT,
  style?: Partial<Pick<DiyTextElement, 'color' | 'fontPresetKey' | 'fontFamily' | 'fontWeight' | 'fontSize'>>
): DiyElement {
  const now = createNowIsoString();
  const safeText = limitDiyTextLength(text);
  const defaultFontPreset =
    DIY_TEXT_FONT_PRESETS.find((item) => item.key === DIY_DEFAULT_TEXT_FONT_PRESET_KEY) ??
    DIY_TEXT_FONT_PRESETS[0];
  const textTransform = getCenteredTransform(152, 60);

  return {
    id: createDiyId('text'),
    type: 'text',
    scene,
    name: '文字',
    text: safeText,
    color: style?.color ?? DIY_DEFAULT_TEXT_COLOR,
    fontSize: style?.fontSize ?? DIY_DEFAULT_TEXT_FONT_SIZE,
    textScale: 1,
    fontPresetKey: style?.fontPresetKey ?? defaultFontPreset.key,
    fontFamily: style?.fontFamily ?? defaultFontPreset.fontFamily,
    fontWeight: style?.fontWeight ?? defaultFontPreset.fontWeight,
    align: 'center',
    opacity: 1,
    locked: false,
    visible: true,
    transform: textTransform,
    boxMode: 'auto',
    textBaseWidth: textTransform.width,
    textBaseHeight: textTransform.height,
    layoutLines: createDiyTextLayout({ text: safeText, fontSize: style?.fontSize ?? DIY_DEFAULT_TEXT_FONT_SIZE }).lines,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * 创建贴纸元素。
 */
export function createStickerElement(
  scene: DiySceneKey,
  preset: DiyStickerPreset
): DiyElement {
  const now = createNowIsoString();

  return {
    id: createDiyId('sticker'),
    type: 'sticker',
    scene,
    name: `贴纸-${preset.label}`,
    stickerKey: preset.key,
    label: preset.label,
    imageUri: preset.imageUri,
    color: preset.color,
    fontSize: DIY_DEFAULT_STICKER_FONT_SIZE,
    opacity: 1,
    locked: false,
    visible: true,
    transform: getCenteredTransform(88, 88),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * 为工艺页生成草稿摘要。
 */
export function buildDraftSummary(draft: DiyDraft): DiyDraftSummary {
  const backgroundScene = draft.scenes.background;
  const foregroundScene = draft.scenes.foreground;
  const hasBackgroundContent = backgroundScene.elements.some((item) => item.visible);
  const hasForegroundContent = foregroundScene.elements.some((item) => item.visible);
  const firstPreviewElement = [...backgroundScene.elements, ...foregroundScene.elements]
    .filter(
      (item) =>
        item.visible &&
        (item.type === 'image' || item.type === 'cutout')
    )
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0];
  const previewAsset = firstPreviewElement
    ? draft.assets.find(
        (item) =>
          item.id ===
          (firstPreviewElement.type === 'image' || firstPreviewElement.type === 'cutout'
            ? firstPreviewElement.assetId
            : '')
      )
    : undefined;

  return {
    hasEffectSelection: Boolean(draft.product.effectKey),
    hasMaterialSelection: Boolean(draft.product.materialKey),
    hasEditorContent: hasBackgroundContent || hasForegroundContent,
    hasBackgroundContent,
    hasForegroundContent,
    lastEditedScene: draft.activeScene,
    backgroundLayerOpacity: 1,
    coverPreviewUri: draft.exports.renderedPreviewUri ?? previewAsset?.uri,
    renderedPreviewUri: draft.exports.renderedPreviewUri,
    previewBackgroundTextureUri: draft.exports.previewBackgroundTextureUri,
    previewForegroundTextureUri: draft.exports.previewForegroundTextureUri,
    renderedPreviewRemoteUri: draft.exports.renderedPreviewRemoteUri,
    printImg1Uri: draft.exports.printImg1Uri,
    printImg1RemoteUri: draft.exports.printImg1RemoteUri,
    printImg2Uri: draft.exports.printImg2Uri,
    printImg2RemoteUri: draft.exports.printImg2RemoteUri,
  };
}

/**
 * 重置草稿的工厂合成状态。
 * 合成产物只是"最近一次合成的记录",下单前会强制重新合成、不做缓存复用;
 * 这里在印刷/渲染产物失效时一并清空,保证草稿上残留的记录始终与当前设计一致,
 * 不会把"旧设计的合成图"误当作当前设计的产物。
 */
export function resetDraftFactoryComposite(draft: DiyDraft) {
  // 所有消费者共享同一 exports 容器；历史 TIFF 字段保留，业务语义不在本批删除。
  draft.exports.factoryCompositeStatus = 'idle';
  draft.exports.factoryCompositeImg1Uri = undefined;
  draft.exports.factoryCompositeImg2Uri = undefined;
  draft.exports.factoryCompositeGeneratedAt = undefined;
  draft.exports.factoryCompositeError = undefined;
}

/**
 * 创建全新的 DIY 草稿对象。
 */
export function createEmptyDraft(params: {
  draftId?: string;
  brandId?: string;
  modelName: string;
  modelId?: string;
  brandName?: string;
  brandLogoUri?: string;
  colorVariants?: DiyDraftColorVariant[];
  activeColorVariantId?: string;
  caseBaseImageUri?: string;
  caseBackImageUri?: string;
  caseMaterialImageUri?: string;
  caseLineImageUri?: string;
  caseRingImageUri?: string;
  caseKnifeImageUri?: string;
  caseKnifeRingImageUri?: string;
  caseMaskImageUri?: string;
  caseModelGlbUri?: string;
  craftMode?: DiyCraftMode;
}): DiyDraft {
  const now = createNowIsoString();
  const craftMode = params.craftMode ?? 'single';
  const activeScene = craftMode === 'dual' ? 'background' : 'foreground';
  const draft: DiyDraft = {
    schemaVersion: DIY_DRAFT_SCHEMA_VERSION,
    draftId: params.draftId ?? createDiyId('draft'),
    createdAt: now,
    updatedAt: now,
    status: 'editing',
    product: {
      brandId: params.brandId,
      brandName: params.brandName,
      brandLogoUri: params.brandLogoUri,
      modelId: params.modelId,
      modelName: params.modelName,
      colorVariants: params.colorVariants,
      activeColorVariantId: params.activeColorVariantId,
      caseBaseImageUri: params.caseBaseImageUri,
      caseBackImageUri: params.caseBackImageUri,
      caseMaterialImageUri: params.caseMaterialImageUri,
      caseLineImageUri: params.caseLineImageUri,
      caseRingImageUri: params.caseRingImageUri,
      caseKnifeImageUri: params.caseKnifeImageUri,
      caseKnifeRingImageUri: params.caseKnifeRingImageUri,
      caseMaskImageUri: params.caseMaskImageUri,
      caseModelGlbUri: params.caseModelGlbUri,
      craftMode,
    },
    activeScene,
    scenes: {
      background: createEmptyScene('background'),
      foreground: {
        ...createEmptyScene('foreground'),
        backgroundOpacity: craftMode === 'dual' ? DIY_DEFAULT_DUAL_BACKGROUND_OPACITY : 1,
      },
    },
    assets: [],
    // 运行时成图统一嵌套；JSON 平铺只在 storage 的映射边界发生。
    exports: {
      renderedPreviewUri: undefined,
      renderedPreviewRemoteUri: undefined,
      printImg1Uri: undefined,
      printImg1RemoteUri: undefined,
      printImg2Uri: undefined,
      printImg2RemoteUri: undefined,
      factoryTifStatus: 'idle',
      factoryTifUri: undefined,
      factoryTifGeneratedAt: undefined,
      factoryTifTemplateKey: undefined,
      factoryTifError: undefined,
      factoryCompositeStatus: 'idle',
      factoryCompositeImg1Uri: undefined,
      factoryCompositeImg2Uri: undefined,
      factoryCompositeGeneratedAt: undefined,
      factoryCompositeError: undefined,
    },
    pendingCutoutAssetId: undefined,
    pendingCutoutSceneKey: undefined,
    summary: {
      hasEffectSelection: false,
      hasMaterialSelection: false,
      hasEditorContent: false,
      hasBackgroundContent: false,
      hasForegroundContent: false,
      lastEditedScene: activeScene,
      renderedPreviewUri: undefined,
    },
  };

  draft.summary = buildDraftSummary(draft);
  return draft;
}

/**
 * 深拷贝草稿对象，避免直接污染状态引用。
 */
export function cloneDraft(draft: DiyDraft): DiyDraft {
  return JSON.parse(JSON.stringify(draft)) as DiyDraft;
}
