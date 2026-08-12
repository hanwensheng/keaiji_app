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
  DIY_TEXT_FONT_PRESETS,
} from './constants';
import type {
  DiyCraftMode,
  DiyDraft,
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
 * 获取场景中按 zIndex 从低到高排序后的元素列表。
 */
export function getSortedElements(scene: DiyScene) {
  return scene.elements
    .map((element, index) => ({ element, index }))
    .sort((left, right) => {
      const zIndexOrder = left.element.zIndex - right.element.zIndex;
      if (zIndexOrder !== 0) {
        return zIndexOrder;
      }

      // Preserve the stored order when older drafts contain duplicate zIndex values.
      return left.index - right.index;
    })
    .map(({ element }) => element);
}

/**
 * 获取当前场景中下一个可用 zIndex。
 */
export function getNextZIndex(scene: DiyScene) {
  return (
    scene.elements.reduce((maxValue, item) => Math.max(maxValue, item.zIndex), 0) + 1
  );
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
 * 标准化场景图层顺序，避免出现重复或稀疏的 zIndex。
 */
export function normalizeSceneElements(scene: DiyScene): DiyScene {
  const sorted = getSortedElements(scene);
  const nextZIndexById = new Map(sorted.map((item, index) => [item.id, index + 1]));

  return {
    ...scene,
    elements: scene.elements.map((item) => ({
      ...item,
      zIndex: nextZIndexById.get(item.id) ?? item.zIndex,
    })),
  };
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
  const sorted = getSortedElements(scene);
  const currentIndex = sorted.findIndex((item) => item.id === elementId);

  if (currentIndex < 0) {
    return scene;
  }

  const targetIndex =
    direction === 'up'
      ? clamp(currentIndex + 1, 0, sorted.length - 1)
      : clamp(currentIndex - 1, 0, sorted.length - 1);

  if (targetIndex === currentIndex) {
    return scene;
  }

  const currentItem = sorted[currentIndex];
  const targetItem = sorted[targetIndex];

  return {
    ...scene,
    // Keep native nodes and every unrelated element object stable. Only the two
    // neighboring layers exchange stacking values, so image sources and layout
    // props are not rebuilt during an up/down action.
    elements: scene.elements.map((item) => {
      if (item.id === currentItem.id) {
        return { ...item, zIndex: targetItem.zIndex };
      }

      if (item.id === targetItem.id) {
        return { ...item, zIndex: currentItem.zIndex };
      }

      return item;
    }),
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
  const sorted = getSortedElements(scene);
  const currentIndex = sorted.findIndex((item) => item.id === elementId);

  if (currentIndex < 0) {
    return scene;
  }

  if (
    (edge === 'front' && currentIndex === sorted.length - 1) ||
    (edge === 'back' && currentIndex === 0)
  ) {
    return scene;
  }

  const currentItem = sorted[currentIndex];
  const nextZIndexById = new Map<string, number>();

  if (edge === 'front') {
    sorted.slice(currentIndex + 1).forEach((item) => {
      nextZIndexById.set(item.id, item.zIndex - 1);
    });
    nextZIndexById.set(currentItem.id, sorted[sorted.length - 1].zIndex);
  } else {
    sorted.slice(0, currentIndex).forEach((item) => {
      nextZIndexById.set(item.id, item.zIndex + 1);
    });
    nextZIndexById.set(currentItem.id, sorted[0].zIndex);
  }

  return {
    ...scene,
    // Keep zIndex values bounded while preserving every native node and image
    // source. Only layers crossed by the selected element receive a style update.
    elements: scene.elements.map((item) => {
      const nextZIndex = nextZIndexById.get(item.id);
      return nextZIndex === undefined ? item : { ...item, zIndex: nextZIndex };
    }),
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
  zIndex: number;
}): DiyElement {
  const now = createNowIsoString();
  const fitSize = calculateAssetFitSize(params.width, params.height);

  return {
    id: createDiyId(params.type),
    type: params.type,
    scene: params.scene,
    name: params.name,
    assetId: params.assetId,
    opacity: 1,
    zIndex: params.zIndex,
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
  zIndex: number,
  text = DIY_DEFAULT_TEXT,
  style?: Partial<Pick<DiyTextElement, 'color' | 'fontPresetKey' | 'fontFamily' | 'fontWeight' | 'fontSize'>>
): DiyElement {
  const now = createNowIsoString();
  const defaultFontPreset =
    DIY_TEXT_FONT_PRESETS.find((item) => item.key === DIY_DEFAULT_TEXT_FONT_PRESET_KEY) ??
    DIY_TEXT_FONT_PRESETS[0];

  return {
    id: createDiyId('text'),
    type: 'text',
    scene,
    name: '文字',
    text,
    color: style?.color ?? DIY_DEFAULT_TEXT_COLOR,
    fontSize: style?.fontSize ?? DIY_DEFAULT_TEXT_FONT_SIZE,
    fontPresetKey: style?.fontPresetKey ?? defaultFontPreset.key,
    fontFamily: style?.fontFamily ?? defaultFontPreset.fontFamily,
    fontWeight: style?.fontWeight ?? defaultFontPreset.fontWeight,
    align: 'center',
    opacity: 1,
    zIndex,
    locked: false,
    visible: true,
    transform: getCenteredTransform(152, 60),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * 创建贴纸元素。
 */
export function createStickerElement(
  scene: DiySceneKey,
  zIndex: number,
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
    zIndex,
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
    coverPreviewUri: draft.renderedPreviewUri ?? previewAsset?.uri,
    renderedPreviewUri: draft.renderedPreviewUri,
    renderedPreviewRemoteUri: draft.renderedPreviewRemoteUri,
    printImg1Uri: draft.printImg1Uri,
    printImg1RemoteUri: draft.printImg1RemoteUri,
    printImg2Uri: draft.printImg2Uri,
    printImg2RemoteUri: draft.printImg2RemoteUri,
  };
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
  caseBaseImageUri?: string;
  caseBackImageUri?: string;
  caseMaterialImageUri?: string;
  caseLineImageUri?: string;
  caseMaskImageUri?: string;
  caseModelGlbUri?: string;
  craftMode?: DiyCraftMode;
}): DiyDraft {
  const now = createNowIsoString();
  const craftMode = params.craftMode ?? 'single';
  const activeScene = craftMode === 'dual' ? 'background' : 'foreground';
  const draft: DiyDraft = {
    schemaVersion: 1,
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
      caseBaseImageUri: params.caseBaseImageUri,
      caseBackImageUri: params.caseBackImageUri,
      caseMaterialImageUri: params.caseMaterialImageUri,
      caseLineImageUri: params.caseLineImageUri,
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
