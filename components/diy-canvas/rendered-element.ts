import type { DiyElement } from '@/features/diy/document/types';

/** 仅用于当前画布的临时预览，不持久化，不传入隐藏导出画布。 */
export type DiyCanvasPreview = {
  /** 手势临时变换；文字基础字号不变，仅同步整体显示比例。 */
  activeTransformOverride?: { elementId: string; transform: DiyElement['transform']; textScale?: number };
  /** 描边面板的临时样式；关闭或取消面板即自然恢复草稿值。 */
  outlinePreview?: { elementId: string; outlineColor: string; outlineWidth: number };
  /** 文字颜色面板的临时预览。 */
  textColorPreview?: { elementId: string; color: string };
  /** 文字字体面板的临时预览；宽度测量仍由原 RN 宿主负责。 */
  textStylePreview?: {
    elementId: string;
    fontPresetKey: string;
    fontFamily?: string;
    fontWeight: '250' | '300' | '350' | '400' | '500' | '600' | '700' | '900';
  };
};

/**
 * RN 导出/兼容绘制、SVG 绘制与选中框共用的显示副本规则。
 * 顺序固定为手势变换 → 描边 → 文字样式；不修改原元素，未命中预览时复用原引用。
 * 保存与导出仍从草稿快照取值，不能把这里的临时显示副本回写草稿。
 */
export function getDiyRenderedElement(
  source: DiyElement,
  { activeTransformOverride, outlinePreview, textColorPreview, textStylePreview }: DiyCanvasPreview
): DiyElement {
  let element = activeTransformOverride?.elementId === source.id
    ? {
        ...source,
        transform: activeTransformOverride.transform,
        ...(source.type === 'text' && activeTransformOverride.textScale !== undefined
          ? { textScale: activeTransformOverride.textScale }
          : {}),
      }
    : source;
  if (outlinePreview?.elementId === source.id && (element.type === 'image' || element.type === 'cutout' || element.type === 'text')) {
    element = { ...element, outlineColor: outlinePreview.outlineColor, outlineWidth: outlinePreview.outlineWidth };
  }
  if (element.type === 'text') {
    if (textColorPreview?.elementId === source.id) element = { ...element, color: textColorPreview.color };
    if (textStylePreview?.elementId === source.id) {
      element = { ...element, fontPresetKey: textStylePreview.fontPresetKey,
        fontFamily: textStylePreview.fontFamily, fontWeight: textStylePreview.fontWeight };
    }
  }
  return element;
}
