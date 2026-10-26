import {
  DIY_MAX_TOTAL_ELEMENTS,
  DIY_MAX_TEXT_FONT_SIZE,
  DIY_CANVAS_HEIGHT,
  DIY_CANVAS_WIDTH,
  DIY_MIN_ELEMENT_SIZE,
} from './constants';
import type {
  DiyDraft,
  DiyDraftAsset,
  DiyElementTransform,
  DiyElement,
  DiyImageElement,
  DiySceneKey,
  DiyTextElement,
} from './types';
import {
  buildDraftSummary,
  calculateAssetFitSize,
  cloneDraft,
  clamp,
  constrainDiyImageSize,
  createNowIsoString,
  getDiyElementCount,
  resetDraftFactoryComposite,
  getCenteredTransform,
} from './queries';
import { createDiyTextLayout, limitDiyTextLength } from './text-layout';

/**
 * 纯草稿命令：返回新草稿表示已变更，返回 null 表示无效或无变化的空操作。
 * 调用方据此决定是否写历史、触发 React 更新和安排自动保存。
 */
export type DiyDraftCommand = (draft: DiyDraft) => DiyDraft | null;

export type DiyTextStylePatch = Partial<
  Pick<DiyTextElement, 'color' | 'fontPresetKey' | 'fontFamily' | 'fontWeight' | 'fontSize'>
>;

export type DiyImageOutlinePatch = Required<Pick<DiyImageElement, 'outlineColor' | 'outlineWidth'>> &
  Pick<DiyImageElement, 'outlineColorSource' | 'outlineCustomColor'>;

/**
 * 按文本框宽高的较小比例换算文字整体缩放比例；基础字号不变。
 * 统一在领域层限制比例，保证 iOS/Android 使用同一份数值。
 */
export function scaleTextScale(
  baseWidth: number,
  nextWidth: number,
  baseHeight: number,
  nextHeight: number,
  baseFontSize = 1,
) {
  if (
    !Number.isFinite(baseWidth) ||
    baseWidth <= 0 ||
    !Number.isFinite(nextWidth) ||
    !Number.isFinite(baseHeight) ||
    baseHeight <= 0 ||
    !Number.isFinite(nextHeight) ||
    !Number.isFinite(baseFontSize) ||
    baseFontSize <= 0
  ) {
    return 1;
  }

  const scale = Math.min(nextWidth / baseWidth, nextHeight / baseHeight);
  // 允许实际渲染字号缩小到 1，但不允许超过领域上限。
  return Math.max(1 / baseFontSize, Math.min(scale, DIY_MAX_TEXT_FONT_SIZE / baseFontSize));
}

/** 在背景、前景两个场景中按元素 ID 查找位置，保证命令不依赖当前 activeScene。 */
function findElement(draft: DiyDraft, elementId: string) {
  for (const sceneKey of ['background', 'foreground'] as const) {
    const index = draft.scenes[sceneKey].elements.findIndex((item) => item.id === elementId);
    if (index >= 0) return { sceneKey, index };
  }
  return null;
}

/**
 * 统一提交边界：先深拷贝，再更新摘要和时间，最后清理所有可能过期的输出。
 * 这样每个编辑命令都遵守“草稿变更即废弃旧预览/印刷图/工厂图”的不变量。
 */
function commit(draft: DiyDraft, mutate: (next: DiyDraft) => void) {
  const next = cloneDraft(draft);
  mutate(next);
  next.updatedAt = createNowIsoString();
  next.summary = buildDraftSummary(next);
  // 编辑内容变化后，旧成图必须失效，避免订单或预览读取过期结果。
  next.exports.printExportVersion = undefined;
  next.exports.previewExportVersion = undefined;
  next.exports.uploadedImages = undefined;
  next.exports.previewBackgroundTextureUri = undefined;
  next.exports.previewForegroundTextureUri = undefined;
  next.exports.renderedPreviewUri = undefined;
  next.exports.renderedPreviewRemoteUri = undefined;
  next.exports.printImg1Uri = undefined;
  next.exports.printImg1RemoteUri = undefined;
  next.exports.printImg2Uri = undefined;
  next.exports.printImg2RemoteUri = undefined;
  // 任何编辑命令都会改变印刷内容，必须同时使支付前的工厂合成图失效。
  resetDraftFactoryComposite(next);
  return next;
}

/**
 * 更新元素几何变换。锁定元素拒绝变换；图片限定 0.1～10 倍，文字保留最小尺寸，旋转归一到 0–359 度。
 * patch 未造成实际变化时返回 null，避免空历史和无意义成图失效。
 */
export function updateTransform(
  elementId: string,
  patch: Partial<DiyElementTransform>,
  options?: { textScale?: number }
): DiyDraftCommand {
  return (draft) => {
    const found = findElement(draft, elementId);
    if (!found || draft.scenes[found.sceneKey].elements[found.index].locked) return null;
    const currentElement = draft.scenes[found.sceneKey].elements[found.index];
    const nextTransform = currentElement.type === 'text'
      ? {
          ...currentElement.transform,
          ...patch,
          width: Math.max(DIY_MIN_ELEMENT_SIZE, patch.width ?? currentElement.transform.width),
          height: Math.max(DIY_MIN_ELEMENT_SIZE, patch.height ?? currentElement.transform.height),
        }
      : constrainDiyImageSize(currentElement, patch);
    nextTransform.rotation = ((nextTransform.rotation % 360) + 360) % 360;
    const currentTextScale = currentElement.type === 'text' ? currentElement.textScale ?? 1 : 1;
    const currentTextBaseWidth = currentElement.type === 'text'
      ? currentElement.textBaseWidth ?? currentElement.transform.width / currentTextScale
      : undefined;
    const currentTextBaseHeight = currentElement.type === 'text'
      ? currentElement.textBaseHeight ?? currentElement.transform.height / currentTextScale
      : undefined;
    const nextTextScale = currentElement.type === 'text' && options?.textScale !== undefined
      ? Math.max(1 / currentElement.fontSize, Math.min(options.textScale, DIY_MAX_TEXT_FONT_SIZE / currentElement.fontSize))
      : undefined;
    const transformChanged = (['x', 'y', 'width', 'height', 'rotation', 'flipX', 'flipY'] as const)
      .some((key) => nextTransform[key] !== currentElement.transform[key]);
    const textScaleChanged = currentElement.type === 'text'
      && nextTextScale !== undefined
      && nextTextScale !== (currentElement.textScale ?? 1);
    if (!transformChanged && !textScaleChanged) return null;

    const preservedLayoutLines = currentElement.type === 'text'
      ? currentElement.layoutLines ?? createDiyTextLayout({
          text: currentElement.text,
          fontSize: currentElement.fontSize,
          maxWidth: currentElement.transform.width,
        }).lines
      : undefined;

    return commit(draft, (next) => {
      const element = next.scenes[found.sceneKey].elements[found.index];
      next.scenes[found.sceneKey].elements[found.index] = {
        ...element,
        transform: nextTransform,
        ...(element.type !== 'text' ? { scaleBaseWidth: element.scaleBaseWidth ?? element.transform.width } : {}),
        ...(element.type === 'text' && nextTextScale !== undefined ? { textScale: nextTextScale } : {}),
        ...(element.type === 'text' && currentTextBaseWidth !== undefined && currentTextBaseHeight !== undefined
          ? {
              textBaseWidth:
                element.boxMode !== 'fixed' && options?.textScale === undefined
                  ? nextTransform.width
                  : currentTextBaseWidth,
              textBaseHeight:
                element.boxMode !== 'fixed' && options?.textScale === undefined
                  ? nextTransform.height
                  : currentTextBaseHeight,
            }
          : {}),
        ...(element.type === 'text' && preservedLayoutLines ? { layoutLines: preservedLayoutLines } : {}),
        ...(element.type === 'text' && (nextTransform.width !== element.transform.width || nextTransform.height !== element.transform.height)
          ? { boxMode: 'fixed' as const }
          : {}),
        updatedAt: next.updatedAt,
      };
    });
  };
}

/**
 * 调整同一场景内的底到顶顺序；数字目标会被限制在现有数组范围内。
 * front/back 已在目标位置时是空操作，不影响另一个场景。
 */
export function reorderElement(elementId: string, to: 'front' | 'back' | number): DiyDraftCommand {
  return (draft) => {
    const found = findElement(draft, elementId);
    if (!found) return null;

    const elements = draft.scenes[found.sceneKey].elements;
    const target = to === 'front'
      ? elements.length - 1
      : to === 'back'
        ? 0
        : Math.max(0, Math.min(elements.length - 1, to));
    if (target === found.index) return null;

    return commit(draft, (next) => {
      const nextElements = next.scenes[found.sceneKey].elements;
      const [element] = nextElements.splice(found.index, 1);
      nextElements.splice(target, 0, element);
    });
  };
}

/** 删除指定元素；找不到目标时不克隆草稿，避免误清理成图和记录历史。 */
export function removeElement(elementId: string): DiyDraftCommand {
  return (draft) => {
    const found = findElement(draft, elementId);
    if (!found) return null;

    return commit(draft, (next) => {
      next.scenes[found.sceneKey].elements.splice(found.index, 1);
    });
  };
}

/** 切换当前编辑场景；重复选择同一场景不产生新草稿。 */
export function setActiveScene(scene: DiySceneKey): DiyDraftCommand {
  return (draft) => draft.activeScene === scene
    ? null
    : commit(draft, (next) => { next.activeScene = scene; });
}

/**
 * 更新场景透明度；相同值和无效场景不产生新草稿。
 */
export function setSceneOpacity(sceneKey: DiySceneKey, opacity: number): DiyDraftCommand {
  return (draft) => {
    const scene = draft.scenes[sceneKey];
    const nextOpacity = clamp(opacity, 0.1, 1);
    if (!scene || scene.backgroundOpacity === nextOpacity) return null;

    return commit(draft, (next) => {
      next.scenes[sceneKey].backgroundOpacity = nextOpacity;
    });
  };
}

/**
 * 切换或设置元素显隐状态；不可见元素仍保留在草稿中并计入图层预算。
 */
export function setElementVisibility(elementId: string, visible?: boolean): DiyDraftCommand {
  return (draft) => {
    const found = findElement(draft, elementId);
    if (!found) return null;
    const element = draft.scenes[found.sceneKey].elements[found.index];
    const nextVisible = visible ?? !element.visible;
    if (element.visible === nextVisible) return null;

    return commit(draft, (next) => {
      const nextElement = next.scenes[found.sceneKey].elements[found.index];
      next.scenes[found.sceneKey].elements[found.index] = {
        ...nextElement,
        visible: nextVisible,
        updatedAt: next.updatedAt,
      };
    });
  };
}

/**
 * 切换或设置元素锁定状态；锁定只阻止变换，不从命中列表移除元素。
 */
export function setElementLocked(elementId: string, locked?: boolean): DiyDraftCommand {
  return (draft) => {
    const found = findElement(draft, elementId);
    if (!found) return null;
    const element = draft.scenes[found.sceneKey].elements[found.index];
    const nextLocked = locked ?? !element.locked;
    if (element.locked === nextLocked) return null;

    return commit(draft, (next) => {
      const nextElement = next.scenes[found.sceneKey].elements[found.index];
      next.scenes[found.sceneKey].elements[found.index] = {
        ...nextElement,
        locked: nextLocked,
        updatedAt: next.updatedAt,
      };
    });
  };
}

/**
 * 切换图片的铺满/还原状态；还原时按素材原比例居中，避免编辑器绕过领域命令直接改场景。
 */
export function toggleImageFill(elementId: string, assetSize: { width: number; height: number }): DiyDraftCommand {
  return (draft) => {
    const found = findElement(draft, elementId);
    if (!found) return null;
    const element = draft.scenes[found.sceneKey].elements[found.index];
    if (element.type !== 'image' || element.locked) return null;
    const isFilled = element.contentMode === 'cover'
      && element.transform.width === DIY_CANVAS_WIDTH
      && element.transform.height === DIY_CANVAS_HEIGHT;

    return commit(draft, (next) => {
      const nextElement = next.scenes[found.sceneKey].elements[found.index];
      if (nextElement.type !== 'image') return;
      next.scenes[found.sceneKey].elements[found.index] = {
        ...nextElement,
        contentMode: isFilled ? 'contain' : 'cover',
        transform: isFilled
          ? getCenteredTransform(calculateAssetFitSize(assetSize.width, assetSize.height).width, calculateAssetFitSize(assetSize.width, assetSize.height).height)
          : { x: 0, y: 0, width: DIY_CANVAS_WIDTH, height: DIY_CANVAS_HEIGHT, rotation: 0, flipX: false, flipY: false },
        updatedAt: next.updatedAt,
      };
    });
  };
}

/**
 * 更新文字内容；类型不匹配或内容未变化时不创建新草稿。
 */
export function setTextContent(elementId: string, text: string): DiyDraftCommand {
  return (draft) => {
    const found = findElement(draft, elementId);
    if (!found) return null;
    const element = draft.scenes[found.sceneKey].elements[found.index];
    if (element.type !== 'text') return null;
    const safeText = limitDiyTextLength(text);
    if (element.text === safeText) return null;

    return commit(draft, (next) => {
      const nextElement = next.scenes[found.sceneKey].elements[found.index];
      if (nextElement.type !== 'text') return;
      const layout = createDiyTextLayout({ text: safeText, fontSize: nextElement.fontSize, maxWidth: nextElement.boxMode === 'fixed' ? nextElement.transform.width : undefined });
      const autoSize = nextElement.boxMode !== 'fixed';
      const width = autoSize ? layout.width : nextElement.transform.width;
      const height = autoSize ? layout.height : Math.max(nextElement.transform.height, layout.height);
      const centerX = nextElement.transform.x + nextElement.transform.width / 2;
      const centerY = nextElement.transform.y + nextElement.transform.height / 2;
      next.scenes[found.sceneKey].elements[found.index] = {
        ...nextElement,
        text: safeText,
        textScale: 1,
        textBaseWidth: width,
        textBaseHeight: height,
        layoutLines: layout.lines,
        transform: { ...nextElement.transform, width, height, x: centerX - width / 2, y: centerY - height / 2 },
        updatedAt: next.updatedAt,
      };
    });
  };
}

/**
 * 更新文字样式并统一限制字号；相同样式不写历史，避免字体面板重复确认产生空快照。
 */
export function setTextStyle(elementId: string, patch: DiyTextStylePatch): DiyDraftCommand {
  return (draft) => {
    const found = findElement(draft, elementId);
    if (!found) return null;
    const element = draft.scenes[found.sceneKey].elements[found.index];
    if (element.type !== 'text') return null;

    const nextStyle = {
      color: patch.color ?? element.color,
      fontPresetKey: patch.fontPresetKey ?? element.fontPresetKey,
      fontFamily: patch.fontFamily ?? element.fontFamily,
      fontWeight: patch.fontWeight ?? element.fontWeight,
      fontSize: Math.max(1, Math.min(patch.fontSize ?? element.fontSize, DIY_MAX_TEXT_FONT_SIZE)),
    };
    const changed = (Object.keys(nextStyle) as (keyof typeof nextStyle)[])
      .some((key) => nextStyle[key] !== element[key]);
    if (!changed) return null;
    // 切换颜色、字体或字重不重置用户缩放和分行，与面板预览保持一致。
    // transform 是缩放后的文字框，textBaseWidth/Height 是缩放基准；
    // 若把基准覆盖为当前框并将 textScale 清成 1，确认样式后字面会缩回基础字号。
    // 只有显式修改基础字号才沿用字号重排规则。
    const layoutChanged = nextStyle.fontSize !== element.fontSize;

    return commit(draft, (next) => {
      const nextElement = next.scenes[found.sceneKey].elements[found.index];
      if (nextElement.type !== 'text') return;
      next.scenes[found.sceneKey].elements[found.index] = {
        ...nextElement,
        ...nextStyle,
        ...(layoutChanged ? {
          textScale: 1,
          textBaseWidth: nextElement.transform.width,
          textBaseHeight: nextElement.transform.height,
          layoutLines: createDiyTextLayout({
            text: nextElement.text,
            fontSize: nextStyle.fontSize,
            maxWidth: nextElement.boxMode === 'fixed' ? nextElement.transform.width : undefined,
          }).lines,
        } : {}),
        updatedAt: next.updatedAt,
      };
    });
  };
}

/**
 * 确认图片/抠图/文字描边（保留原命令名兼容调用方）；宽度为 0 时清空全部描边字段，表示关闭描边。
 */
export function setImageOutline(elementId: string, patch: DiyImageOutlinePatch): DiyDraftCommand {
  return (draft) => {
    const found = findElement(draft, elementId);
    if (!found) return null;
    const element = draft.scenes[found.sceneKey].elements[found.index];
    if (element.type !== 'image' && element.type !== 'cutout' && element.type !== 'text') return null;
    // 文字按 0.4 单位归一到六档（乘/除 2.5），不能沿用图片的 2 单位档位。
    // 在命令边界兜底非法输入，确保复制、撤销和落盘消费同一套有效样式。
    const width = element.type === 'text'
      ? (Number.isFinite(patch.outlineWidth) ? Math.round(Math.max(0, Math.min(2, patch.outlineWidth)) * 2.5) / 2.5 : 0)
      : patch.outlineWidth;

    const nextOutline = {
      outlineColor: width > 0 ? patch.outlineColor : undefined,
      outlineCustomColor: width > 0 ? patch.outlineCustomColor : undefined,
      outlineColorSource: width > 0 ? patch.outlineColorSource : undefined,
      outlineWidth: width > 0 ? width : undefined,
    };
    const changed = (Object.keys(nextOutline) as (keyof typeof nextOutline)[])
      .some((key) => nextOutline[key] !== element[key]);
    if (!changed) return null;

    return commit(draft, (next) => {
      const nextElement = next.scenes[found.sceneKey].elements[found.index];
      if (nextElement.type !== 'image' && nextElement.type !== 'cutout' && nextElement.type !== 'text') return;
      next.scenes[found.sceneKey].elements[found.index] = {
        ...nextElement,
        ...nextOutline,
        updatedAt: next.updatedAt,
      };
    });
  };
}

/**
 * 新增一个元素；领域层再次校验共享 20 层预算和元素 ID，避免调用方绕过提示直接写入。
 */
export function insertElement(element: DiyElement): DiyDraftCommand {
  return (draft) => {
    if (!canInsertDiyElement(draft) || findElement(draft, element.id)) return null;

    return commit(draft, (next) => {
      // 新元素也要断开调用方临时对象，避免后续选中态修改反向污染草稿。
      const insertedElement = JSON.parse(JSON.stringify(element)) as DiyElement;
      next.scenes[element.scene].elements.push(insertedElement);
    });
  };
}

/** 异步素材结果只提交增量，不能用准备阶段的整份文档覆盖期间的新编辑。 */
export function applyPreparedImageAsset(element: DiyElement, asset: DiyDraftAsset, sourceAssetId?: string): DiyDraftCommand {
  return draft => {
    if ((element.type !== 'image' && element.type !== 'cutout') || element.assetId !== asset.id) return null;
    const location = findElement(draft, element.id);
    const existing = location && draft.scenes[location.sceneKey].elements[location.index];
    if (existing && (existing.type === 'image' || existing.type === 'cutout') && existing.assetId === asset.id) return draft;
    if (sourceAssetId) {
      if (!existing || existing.type !== 'image' || existing.assetId !== sourceAssetId) return null;
    } else if (location || !canInsertDiyElement(draft)) return null;
    return commit(draft, next => {
      next.assets = [JSON.parse(JSON.stringify(asset)), ...next.assets.filter(item => item.id !== asset.id)];
      if (location && sourceAssetId) {
        const current = next.scenes[location.sceneKey].elements[location.index];
        next.scenes[location.sceneKey].elements[location.index] = { ...current, type: 'cutout', assetId: asset.id, updatedAt: next.updatedAt } as DiyElement;
      } else {
        next.scenes[element.scene].elements.push(JSON.parse(JSON.stringify(element)));
      }
      next.status = 'editing';
    });
  };
}

/** 判断背景与前景合计是否仍可新增一个图层，隐藏元素也计入预算。 */
export function canInsertDiyElement(draft: DiyDraft) {
  return getDiyElementCount(draft) < DIY_MAX_TOTAL_ELEMENTS;
}

/** 执行领域命令的窄入口；命令本身不接触 React、存储或路由。 */
export function applyDiyCommand(draft: DiyDraft, command: DiyDraftCommand) {
  return command(draft);
}
