import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GestureResponderEvent, LayoutChangeEvent, View } from "react-native";

import {
  DIY_DEFAULT_IMAGE_OUTLINE_COLOR,
  DIY_DEFAULT_IMAGE_OUTLINE_WIDTH,
  DIY_IMAGE_OUTLINE_COLOR_PRESETS,
  DIY_IMAGE_OUTLINE_WIDTH_PRESETS,
} from "@/features/diy/document/constants";
import type { DiyImageElement } from "@/features/diy/document/types";
import { useDesignScale } from "@/hooks/use-design-scale";

export type ImageOutlineDraft = {
  elementId: string;
  color: string;
  customColor?: string;
  colorSource: "custom" | "preset";
  width: number;
};

type HsvColor = { hue: number; saturation: number; value: number };
type PickerLayout = { width: number; height: number };

export const OUTLINE_WIDTH_DOT_SIZES = [6, 8, 10, 12, 14, 16] as const;

function clampColorChannel(value: number) {
  return Math.min(1, Math.max(0, value));
}

function getInitialOutlineWidth(width: number | undefined) {
  return (DIY_IMAGE_OUTLINE_WIDTH_PRESETS as readonly number[]).includes(width ?? -1)
    ? width!
    : DIY_DEFAULT_IMAGE_OUTLINE_WIDTH;
}

function getNearestOutlineWidth(progress: number) {
  const lastIndex = DIY_IMAGE_OUTLINE_WIDTH_PRESETS.length - 1;
  const index = Math.max(0, Math.min(lastIndex, Math.ceil(clampColorChannel(progress) * lastIndex - 0.5)));
  return DIY_IMAGE_OUTLINE_WIDTH_PRESETS[index];
}

export function hsvToHex({ hue, saturation, value }: HsvColor) {
  const normalizedHue = ((hue % 360) + 360) % 360;
  const chroma = clampColorChannel(value) * clampColorChannel(saturation);
  const second = chroma * (1 - Math.abs(((normalizedHue / 60) % 2) - 1));
  const match = clampColorChannel(value) - chroma;
  const [red, green, blue] =
    normalizedHue < 60 ? [chroma, second, 0] : normalizedHue < 120 ? [second, chroma, 0] : normalizedHue < 180 ? [0, chroma, second] : normalizedHue < 240 ? [0, second, chroma] : normalizedHue < 300 ? [second, 0, chroma] : [chroma, 0, second];
  const toHex = (channel: number) => Math.round((channel + match) * 255).toString(16).padStart(2, "0");
  return `#${toHex(red)}${toHex(green)}${toHex(blue)}`.toUpperCase();
}

export function hexToHsv(color: string): HsvColor {
  const normalized = color.replace("#", "");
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

export function getOutlineCheckmarkColor(color: string) {
  const normalized = color.replace("#", "");
  if (!/^[0-9A-Fa-f]{6}$/.test(normalized)) return "#1C1C1E";
  const red = Number.parseInt(normalized.slice(0, 2), 16);
  const green = Number.parseInt(normalized.slice(2, 4), 16);
  const blue = Number.parseInt(normalized.slice(4, 6), 16);
  return (red * 299 + green * 587 + blue * 114) / 1000 < 96 ? "#FFFFFF" : "#1C1C1E";
}

export function useImageOutlineEditor({
  selectedImageElement,
  disabled,
  updateSelectedImageOutline,
}: {
  selectedImageElement?: DiyImageElement;
  disabled: boolean;
  updateSelectedImageOutline: (patch: {
    outlineColor: string;
    outlineCustomColor?: string;
    outlineColorSource: "custom" | "preset";
    outlineWidth: number;
  }) => void;
}) {
  const { scaleSize } = useDesignScale();
  const outlineWidthSliderRef = useRef<View>(null);
  const outlineWidthSliderBoundsRef = useRef<{ x: number; width: number } | null>(null);
  const [draft, setDraft] = useState<ImageOutlineDraft | null>(null);
  // Keep picker coordinates in HSV. Reconstructing HSV from an 8-bit hex value
  // on every move lets RGB rounding shift the untouched hue thumb.
  const [colorPickerDraft, setColorPickerDraft] = useState<HsvColor | null>(null);
  const [selectedColorItemKey, setSelectedColorItemKey] = useState<string | null>(null);
  const [colorPickerLayout, setColorPickerLayout] = useState<PickerLayout | null>(null);
  const hueSliderRef = useRef<View>(null);
  const hueSliderBoundsRef = useRef<{ x: number; width: number } | null>(null);
  const [hueSliderLayout, setHueSliderLayout] = useState<PickerLayout | null>(null);

  const colorItems = useMemo(() => {
    const presets = DIY_IMAGE_OUTLINE_COLOR_PRESETS.map((color, index) => ({ key: `preset-${index}`, color }));
    return draft?.customColor ? [{ key: "custom", color: draft.customColor }, ...presets] : presets;
  }, [draft?.customColor]);

  const close = useCallback(() => {
    setColorPickerDraft(null);
    setSelectedColorItemKey(null);
    setDraft(null);
  }, []);

  useEffect(() => {
    if (draft && (!selectedImageElement || selectedImageElement.id !== draft.elementId)) close();
  }, [close, draft, selectedImageElement]);

  const open = useCallback(() => {
    if (!selectedImageElement || disabled) return;
    const color = selectedImageElement.outlineColor ?? DIY_DEFAULT_IMAGE_OUTLINE_COLOR;
    const customColor = selectedImageElement.outlineCustomColor ?? ((DIY_IMAGE_OUTLINE_COLOR_PRESETS as readonly string[]).includes(color) ? undefined : color);
    const colorSource = customColor && (selectedImageElement.outlineColorSource === "custom" || (!selectedImageElement.outlineColorSource && color === customColor)) ? "custom" : "preset";
    const presetIndex = DIY_IMAGE_OUTLINE_COLOR_PRESETS.findIndex((item) => item === color);
    setDraft({ elementId: selectedImageElement.id, color, customColor, colorSource, width: getInitialOutlineWidth(selectedImageElement.outlineWidth) });
    setSelectedColorItemKey(colorSource === "custom" ? "custom" : `preset-${Math.max(presetIndex, 0)}`);
  }, [disabled, selectedImageElement]);

  const confirm = useCallback(() => {
    if (!draft || draft.elementId !== selectedImageElement?.id) {
      close();
      return;
    }
    updateSelectedImageOutline({ outlineColor: draft.color, outlineCustomColor: draft.customColor, outlineColorSource: draft.colorSource, outlineWidth: draft.width });
    setDraft(null);
  }, [close, draft, selectedImageElement?.id, updateSelectedImageOutline]);

  const confirmColorPicker = useCallback(() => {
    if (!colorPickerDraft) return;
    const color = hsvToHex(colorPickerDraft);
    setDraft((current) => current ? { ...current, color, customColor: color, colorSource: "custom" } : current);
    setSelectedColorItemKey("custom");
    setColorPickerDraft(null);
  }, [colorPickerDraft]);

  const handleColorPickerPress = useCallback((event: GestureResponderEvent) => {
    if (!colorPickerDraft || !colorPickerLayout) return;
    const { locationX, locationY } = event.nativeEvent;
    setColorPickerDraft({
      ...colorPickerDraft,
      saturation: clampColorChannel(locationX / colorPickerLayout.width),
      value: clampColorChannel(1 - locationY / colorPickerLayout.height),
    });
  }, [colorPickerDraft, colorPickerLayout]);

  const handleHueSliderPress = useCallback((event: GestureResponderEvent) => {
    if (!colorPickerDraft || !hueSliderLayout) return;
    const bounds = hueSliderBoundsRef.current;
    const progress = bounds ? (event.nativeEvent.pageX - bounds.x) / bounds.width : event.nativeEvent.locationX / hueSliderLayout.width;
    const hue = clampColorChannel(progress) * 360;
    setColorPickerDraft((current) => current ? { ...current, hue } : current);
  }, [colorPickerDraft, hueSliderLayout]);

  const handleWidthSliderMove = useCallback((event: GestureResponderEvent) => {
    const bounds = outlineWidthSliderBoundsRef.current;
    if (!bounds) return;
    const padding = scaleSize(9);
    const width = getNearestOutlineWidth((event.nativeEvent.pageX - bounds.x - padding) / Math.max(1, bounds.width - padding * 2));
    setDraft((current) => current && current.width !== width ? { ...current, width } : current);
  }, [scaleSize]);

  return {
    draft,
    colorPickerDraft,
    colorItems,
    selectedColorItemKey,
    colorPickerLayout,
    hueSliderLayout,
    hueSliderRef,
    outlineWidthSliderRef,
    open,
    close,
    confirm,
    openColorPicker: () => draft && setColorPickerDraft(hexToHsv(draft.color)),
    cancelColorPicker: () => setColorPickerDraft(null),
    confirmColorPicker,
    selectColor: (key: string, color: string) => {
      setDraft((current) => current ? { ...current, color, colorSource: key === "custom" ? "custom" : "preset" } : current);
      setSelectedColorItemKey(key);
    },
    selectWidth: (width: number) => setDraft((current) => current ? { ...current, width } : current),
    onColorPickerLayout: (event: LayoutChangeEvent) => setColorPickerLayout(event.nativeEvent.layout),
    onHueSliderLayout: (event: LayoutChangeEvent) => {
      setHueSliderLayout(event.nativeEvent.layout);
      hueSliderRef.current?.measureInWindow((x, _y, width) => { hueSliderBoundsRef.current = { x, width }; });
    },
    onWidthSliderLayout: () => outlineWidthSliderRef.current?.measureInWindow((x, _y, width) => { outlineWidthSliderBoundsRef.current = { x, width }; }),
    handleColorPickerPress,
    handleHueSliderPress,
    handleWidthSliderMove,
  };
}

export type ImageOutlineEditorController = ReturnType<typeof useImageOutlineEditor>;
