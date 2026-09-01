import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GestureResponderEvent, LayoutChangeEvent } from 'react-native';

import { DIY_TEXT_COLOR_PRESETS } from '@/features/diy-editor/constants';
import type { DiyTextElement } from '@/features/diy-editor/types';

type HsvColor = { hue: number; saturation: number; value: number };
type PickerLayout = { width: number; height: number };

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
  updateSelectedTextStyle: (patch: Pick<DiyTextElement, 'color'>) => void;
}) {
  const [fontVisible, setFontVisible] = useState(false);
  const [colorDraft, setColorDraft] = useState<{ elementId: string; color: string; customColor?: string } | null>(null);
  const [colorPickerDraft, setColorPickerDraft] = useState<string | null>(null);
  const [colorPickerLayout, setColorPickerLayout] = useState<PickerLayout | null>(null);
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

  useEffect(() => {
    if (!selectedTextElement) {
      setFontVisible(false);
      closeColor();
      return;
    }
    if (colorDraft?.elementId !== selectedTextElement.id) closeColor();
  }, [closeColor, colorDraft?.elementId, selectedTextElement]);

  const openColor = useCallback(() => {
    if (!selectedTextElement || disabled) return;
    const customColor = (DIY_TEXT_COLOR_PRESETS as readonly string[]).includes(selectedTextElement.color) ? undefined : selectedTextElement.color;
    setColorDraft({ elementId: selectedTextElement.id, color: selectedTextElement.color, customColor });
  }, [disabled, selectedTextElement]);

  const confirmColor = useCallback(() => {
    if (colorDraft && colorDraft.elementId === selectedTextElement?.id) updateSelectedTextStyle({ color: colorDraft.color });
    closeColor();
  }, [closeColor, colorDraft, selectedTextElement?.id, updateSelectedTextStyle]);

  return {
    fontVisible,
    colorDraft,
    colorPickerDraft,
    colorItems,
    selectedColorItemKey,
    colorPickerLayout,
    hueSliderLayout,
    openFont: () => !disabled && selectedTextElement && setFontVisible(true),
    closeFont: () => setFontVisible(false),
    openColor,
    closeColor,
    confirmColor,
    openColorPicker: () => colorDraft && setColorPickerDraft(colorDraft.color),
    cancelColorPicker: () => setColorPickerDraft(null),
    confirmColorPicker: () => {
      if (!colorPickerDraft) return;
      setColorDraft((current) => current ? { ...current, color: colorPickerDraft, customColor: colorPickerDraft } : current);
      setColorPickerDraft(null);
    },
    selectColor: (color: string) => setColorDraft((current) => current ? { ...current, color } : current),
    onColorPickerLayout: (event: LayoutChangeEvent) => setColorPickerLayout(event.nativeEvent.layout),
    onHueSliderLayout: (event: LayoutChangeEvent) => setHueSliderLayout(event.nativeEvent.layout),
    handleColorPickerPress: (event: GestureResponderEvent) => {
      if (!colorPickerDraft || !colorPickerLayout) return;
      const { hue } = hexToHsv(colorPickerDraft);
      setColorPickerDraft(hsvToHex({ hue, saturation: clampChannel(event.nativeEvent.locationX / colorPickerLayout.width), value: clampChannel(1 - event.nativeEvent.locationY / colorPickerLayout.height) }));
    },
    handleHueSliderPress: (event: GestureResponderEvent) => {
      if (!colorPickerDraft || !hueSliderLayout) return;
      const { saturation, value } = hexToHsv(colorPickerDraft);
      setColorPickerDraft(hsvToHex({ hue: clampChannel(event.nativeEvent.locationX / hueSliderLayout.width) * 360, saturation, value }));
    },
  };
}

export type TextEditorController = ReturnType<typeof useTextEditor>;
