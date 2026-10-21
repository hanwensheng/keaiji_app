/**
 * S5 文字模块：从旧工作区迁入，保留既有 UI、状态与事件顺序。
 * 草稿写回和素材操作由 features/diy 领域持有；本文件只协调 UI，不创建第二份草稿或历史栈。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GestureResponderEvent, LayoutChangeEvent, View } from 'react-native';

import { DIY_TEXT_COLOR_PRESETS } from '@/features/diy/document/constants';
import {
  ensureDiyRemoteFont,
  getDiyRemoteFontDefaultVariant,
  getDiyRemoteFontVariant,
  isDiyRemoteFontCached,
  listRemoteDiyFonts,
} from '../index.api';
import type { DiyRemoteFont } from '@/features/diy/font/repository';
import type { DiyFontWeight, DiyTextElement } from '@/features/diy/document/types';

type HsvColor = { hue: number; saturation: number; value: number };
type PickerLayout = { width: number; height: number };
type TextStylePatch = Pick<DiyTextElement, 'color'> | Partial<Pick<DiyTextElement, 'fontPresetKey' | 'fontFamily' | 'fontWeight'>>;
type FontDraft = {
  elementId: string;
  fontPresetKey: string;
  fontFamily?: string;
  fontWeight: DiyFontWeight;
  supportsWeight: boolean;
  font?: DiyRemoteFont;
};

function clampChannel(value: number) {
  return Math.min(1, Math.max(0, value));
}

export function hsvToHex({ hue, saturation, value }: HsvColor) {
  const normalizedHue = ((hue % 360) + 360) % 360;
  const chroma = clampChannel(value) * clampChannel(saturation);
  const second = chroma * (1 - Math.abs(((normalizedHue / 60) % 2) - 1));
  const match = clampChannel(value) - chroma;
  const [red, green, blue] = normalizedHue < 60 ? [chroma, second, 0] : normalizedHue < 120 ? [second, chroma, 0] : normalizedHue < 180 ? [0, chroma, second] : normalizedHue < 240 ? [0, second, chroma] : normalizedHue < 300 ? [second, 0, chroma] : [chroma, 0, second];
  const toHex = (channel: number) => Math.round((channel + match) * 255).toString(16).padStart(2, '0');
  return `#${toHex(red)}${toHex(green)}${toHex(blue)}`.toUpperCase();
}

export function hexToHsv(color: string): HsvColor {
  const normalized = color.replace('#', '');
  if (!/^[0-9A-Fa-f]{6}$/.test(normalized)) return { hue: 0, saturation: 0, value: 1 };
  const red = Number.parseInt(normalized.slice(0, 2), 16) / 255;
  const green = Number.parseInt(normalized.slice(2, 4), 16) / 255;
  const blue = Number.parseInt(normalized.slice(4, 6), 16) / 255;
  const maximum = Math.max(red, green, blue);
  const minimum = Math.min(red, green, blue);
  const delta = maximum - minimum;
  const hue = delta === 0 ? 0 : maximum === red ? 60 * (((green - blue) / delta) % 6) : maximum === green ? 60 * ((blue - red) / delta + 2) : 60 * ((red - green) / delta + 4);
  return { hue: (hue + 360) % 360, saturation: maximum === 0 ? 0 : delta / maximum, value: maximum };
}

export function getTextCheckmarkColor(color: string) {
  const normalized = color.replace('#', '');
  if (!/^[0-9A-Fa-f]{6}$/.test(normalized)) return '#1C1C1E';
  const red = Number.parseInt(normalized.slice(0, 2), 16);
  const green = Number.parseInt(normalized.slice(2, 4), 16);
  const blue = Number.parseInt(normalized.slice(4, 6), 16);
  return (red * 299 + green * 587 + blue * 114) / 1000 < 96 ? '#FFFFFF' : '#1C1C1E';
}

export function useTextEditor({
  selectedTextElement,
  disabled,
  updateSelectedTextStyle,
}: {
  selectedTextElement?: DiyTextElement;
  disabled: boolean;
  updateSelectedTextStyle: (patch: TextStylePatch) => void;
}) {
  const [fontVisible, setFontVisible] = useState(false);
  const [fontItems, setFontItems] = useState<DiyRemoteFont[]>([]);
  const [fontListStatus, setFontListStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [fontLoadingId, setFontLoadingId] = useState<string | null>(null);
  const [fontDownloadError, setFontDownloadError] = useState<string | null>(null);
  const [defaultTextStyle, setDefaultTextStyle] = useState<Partial<Pick<DiyTextElement, 'fontPresetKey' | 'fontFamily' | 'fontWeight'>>>({});
  const [fontDraft, setFontDraft] = useState<FontDraft | null>(null);
  const [colorDraft, setColorDraft] = useState<{ elementId: string; color: string; customColor?: string } | null>(null);
  const [colorPickerDraft, setColorPickerDraft] = useState<HsvColor | null>(null);
  const [colorPickerLayout, setColorPickerLayout] = useState<PickerLayout | null>(null);
  const hueSliderRef = useRef<View>(null);
  const hueSliderBoundsRef = useRef<{ x: number; width: number } | null>(null);
  const [hueSliderLayout, setHueSliderLayout] = useState<PickerLayout | null>(null);

  const colorItems = useMemo(() => {
    const presets = DIY_TEXT_COLOR_PRESETS.map((color, index) => ({ key: `preset-${index}`, color }));
    return colorDraft?.customColor ? [{ key: 'custom', color: colorDraft.customColor }, ...presets] : presets;
  }, [colorDraft?.customColor]);
  const selectedColorItemKey = useMemo(() => {
    if (!colorDraft) return null;
    return colorDraft.customColor === colorDraft.color ? 'custom' : `preset-${Math.max(0, DIY_TEXT_COLOR_PRESETS.indexOf(colorDraft.color))}`;
  }, [colorDraft]);

  const closeColor = useCallback(() => {
    setColorPickerDraft(null);
    setColorDraft(null);
  }, []);

  /** 进入工作区加载字体目录并预热默认字体；下载失败保留原兜底，不阻塞编辑。 */
  const loadFonts = useCallback(async () => {
    setFontListStatus('loading');
    try {
      const items = await listRemoteDiyFonts();
      setFontItems(items);
      setFontDraft((current) => {
        const selectedFont = items.find((item) => item.key === current?.fontPresetKey);
        return current && selectedFont
          ? { ...current, supportsWeight: selectedFont.supportsWeight, font: selectedFont }
          : current;
      });
      const defaultFont = items[0];
      if (defaultFont) {
        try {
          const defaultVariant = getDiyRemoteFontDefaultVariant(defaultFont);
          const cached = await isDiyRemoteFontCached(defaultFont, defaultVariant?.weight);
          if (!cached) setFontLoadingId(defaultFont.id);
          await ensureDiyRemoteFont(defaultFont, defaultVariant?.weight);
          setDefaultTextStyle({
            fontPresetKey: defaultFont.key,
            fontFamily: defaultVariant?.family ?? defaultFont.family,
            fontWeight: defaultVariant?.weight ?? '400',
          });
        } catch {
          setDefaultTextStyle({});
        } finally {
          setFontLoadingId(null);
        }
      }
      setFontListStatus('ready');
    } catch {
      setFontListStatus('error');
    }
  }, []);

  useEffect(() => {
    void loadFonts();
  }, [loadFonts]);

  const closeFont = useCallback(() => {
    setFontVisible(false);
    setFontLoadingId(null);
    setFontDownloadError(null);
    setFontDraft(null);
  }, []);

  useEffect(() => {
    if (!selectedTextElement) {
      closeFont();
      closeColor();
      return;
    }
    if (fontDraft?.elementId !== selectedTextElement.id) closeFont();
    if (colorDraft?.elementId !== selectedTextElement.id) closeColor();
  }, [closeColor, closeFont, colorDraft?.elementId, fontDraft?.elementId, selectedTextElement]);

  /** 只有选中文字且页面未锁定才打开；颜色先存局部草稿，确认才写领域。 */
  const openColor = useCallback(() => {
    if (!selectedTextElement || disabled) return;
    const customColor = (DIY_TEXT_COLOR_PRESETS as readonly string[]).includes(selectedTextElement.color) ? undefined : selectedTextElement.color;
    setColorDraft({ elementId: selectedTextElement.id, color: selectedTextElement.color, customColor });
  }, [disabled, selectedTextElement]);

  /** 确认时核对目标 ID，避免切图层后将旧颜色写给新图层；写回后关闭。 */
  const confirmColor = useCallback(() => {
    if (colorDraft && colorDraft.elementId === selectedTextElement?.id) updateSelectedTextStyle({ color: colorDraft.color });
    closeColor();
  }, [closeColor, colorDraft, selectedTextElement?.id, updateSelectedTextStyle]);

  const openFont = useCallback(() => {
    if (!selectedTextElement || disabled) return;
    const selectedFont = fontItems.find((item) => item.key === selectedTextElement.fontPresetKey);
    setFontDownloadError(null);
    setFontDraft({
      elementId: selectedTextElement.id,
      fontPresetKey: selectedTextElement.fontPresetKey,
      fontFamily: selectedTextElement.fontFamily,
      fontWeight: selectedTextElement.fontWeight,
      supportsWeight: selectedFont?.supportsWeight ?? false,
      font: selectedFont,
    });
    setFontVisible(true);
    if (fontListStatus === 'idle' || fontListStatus === 'error') {
      void loadFonts();
    }
  }, [disabled, fontItems, fontListStatus, loadFonts, selectedTextElement]);

  /** 异步下载完成后仍核对局部草稿 ID；取消或切图层不恢复已关闭的编辑态。 */
  const selectFont = useCallback(async (font: DiyRemoteFont) => {
    if (!fontDraft || fontLoadingId) return;
    setFontDownloadError(null);
    try {
      const defaultVariant = getDiyRemoteFontDefaultVariant(font);
      const cached = await isDiyRemoteFontCached(font, defaultVariant?.weight);
      if (!cached) setFontLoadingId(font.id);
      await ensureDiyRemoteFont(font, defaultVariant?.weight);
      setFontDraft((current) => current && current.elementId === fontDraft.elementId ? {
        ...current,
        fontPresetKey: font.key,
        fontFamily: defaultVariant?.family ?? font.family,
        fontWeight: defaultVariant?.weight ?? '400',
        supportsWeight: font.supportsWeight,
        font,
      } : current);
    } catch {
      setFontDownloadError('字体下载失败，请重试。');
    } finally {
      setFontLoadingId(null);
    }
  }, [fontDraft, fontLoadingId]);

  /** 仅接口支持字重且对应变体存在时下载；保持既有字体缓存策略。 */
  const selectFontWeight = useCallback(async (fontWeight: DiyFontWeight) => {
    if (!fontDraft?.supportsWeight || !fontDraft.font || fontLoadingId) return;
    const variant = getDiyRemoteFontVariant(fontDraft.font, fontWeight);
    if (!variant) return;

    setFontDownloadError(null);
    try {
      const cached = await isDiyRemoteFontCached(fontDraft.font, fontWeight);
      if (!cached) setFontLoadingId(variant.id);
      await ensureDiyRemoteFont(fontDraft.font, fontWeight);
      setFontDraft((current) => current?.elementId === fontDraft.elementId
        ? { ...current, fontFamily: variant.family, fontWeight }
        : current);
    } catch {
      setFontDownloadError('字体下载失败，请重试。');
    } finally {
      setFontLoadingId(null);
    }
  }, [fontDraft, fontLoadingId]);

  /** 字体与字重只在确认且选中 ID 一致时写回，随后清理局部预览。 */
  const confirmFont = useCallback(() => {
    if (fontDraft && fontDraft.elementId === selectedTextElement?.id) {
      updateSelectedTextStyle({
        fontPresetKey: fontDraft.fontPresetKey,
        fontFamily: fontDraft.fontFamily,
        fontWeight: fontDraft.fontWeight,
      });
    }
    closeFont();
  }, [closeFont, fontDraft, selectedTextElement?.id, updateSelectedTextStyle]);

  // 预览只作用于当前选中对象；取消/切换图层后不污染草稿或其他图层。
  const textColorPreview = colorDraft && selectedTextElement?.id === colorDraft.elementId
    ? { elementId: colorDraft.elementId, color: colorDraft.color }
    : undefined;
  const textStylePreview = fontDraft && selectedTextElement?.id === fontDraft.elementId
    ? { elementId: fontDraft.elementId, fontPresetKey: fontDraft.fontPresetKey,
        fontFamily: fontDraft.fontFamily, fontWeight: fontDraft.fontWeight }
    : undefined;

  return {
    textColorPreview, textStylePreview,
    fontVisible,
    fontItems,
    fontListStatus,
    fontLoadingId,
    fontDownloadError,
    defaultTextStyle,
    fontDraft,
    colorDraft,
    colorPickerDraft,
    colorItems,
    selectedColorItemKey,
    colorPickerLayout,
    hueSliderLayout,
    hueSliderRef,
    openFont,
    closeFont,
    retryFonts: loadFonts,
    selectFont,
    selectFontWeight,
    isFontWeightAvailable: (fontWeight: DiyFontWeight) => Boolean(
      fontDraft?.supportsWeight && fontDraft.font && getDiyRemoteFontVariant(fontDraft.font, fontWeight)
    ),
    confirmFont,
    openColor,
    closeColor,
    confirmColor,
    openColorPicker: () => colorDraft && setColorPickerDraft(hexToHsv(colorDraft.color)),
    cancelColorPicker: () => setColorPickerDraft(null),
    confirmColorPicker: () => {
      if (!colorPickerDraft) return;
      const color = hsvToHex(colorPickerDraft);
      const customColor = DIY_TEXT_COLOR_PRESETS.includes(color) ? undefined : color;
      setColorDraft((current) => current ? { ...current, color, customColor } : current);
      setColorPickerDraft(null);
    },
    selectColor: (color: string) => setColorDraft((current) => current ? { ...current, color } : current),
    onColorPickerLayout: (event: LayoutChangeEvent) => setColorPickerLayout(event.nativeEvent.layout),
    onHueSliderLayout: (event: LayoutChangeEvent) => {
      setHueSliderLayout(event.nativeEvent.layout);
      hueSliderRef.current?.measureInWindow((x, _y, width) => { hueSliderBoundsRef.current = { x, width }; });
    },
    handleColorPickerPress: (event: GestureResponderEvent) => {
      if (!colorPickerDraft || !colorPickerLayout) return;
      const { locationX, locationY } = event.nativeEvent;
      setColorPickerDraft((current) => current ? { ...current, saturation: clampChannel(locationX / colorPickerLayout.width), value: clampChannel(1 - locationY / colorPickerLayout.height) } : current);
    },
    handleHueSliderPress: (event: GestureResponderEvent) => {
      if (!colorPickerDraft || !hueSliderLayout) return;
      const bounds = hueSliderBoundsRef.current;
      const progress = bounds ? (event.nativeEvent.pageX - bounds.x) / bounds.width : event.nativeEvent.locationX / hueSliderLayout.width;
      const hue = clampChannel(progress) * 360;
      setColorPickerDraft((current) => current ? { ...current, hue } : current);
    },
  };
}

export type TextEditorController = ReturnType<typeof useTextEditor>;
