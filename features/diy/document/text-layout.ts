import { DIY_CANVAS_WIDTH, DIY_MAX_TEXT_LENGTH, DIY_MIN_ELEMENT_SIZE, DIY_TEXT_LINE_HEIGHT_RATIO } from './constants';
import type { DiyTextElement } from './types';

export type DiyTextLayout = {
  width: number;
  height: number;
  lines: string[];
  longestLineWidth?: number;
};

/** 将 Unicode 组合序列作为一个用户感知字符。 */
export function splitDiyTextCharacters(text: string) {
  const codePoints = Array.from(text);
  const characters: string[] = [];
  for (const codePoint of codePoints) {
    const previous = characters[characters.length - 1];
    const isJoiner = /^[\uFE0E\uFE0F\u200D\u20E3\u{1F3FB}-\u{1F3FF}]$/u.test(codePoint);
    const joinsPreviousEmoji = previous?.endsWith('\u200D');
    const isRegionalIndicator = /^[\u{1F1E6}-\u{1F1FF}]$/u.test(codePoint);
    const previousIsRegionalIndicator = previous ? /^[\u{1F1E6}-\u{1F1FF}]$/u.test(previous) : false;
    if (previous && (isJoiner || joinsPreviousEmoji || (isRegionalIndicator && previousIsRegionalIndicator))) {
      characters[characters.length - 1] = previous + codePoint;
    } else {
      characters.push(codePoint);
    }
  }
  return characters;
}

export function countDiyTextCharacters(text: string) {
  return splitDiyTextCharacters(text).length;
}

/** 按用户感知字符截断，避免拆开 Emoji 代理对或组合序列。 */
export function limitDiyTextLength(text: string, maxLength = DIY_MAX_TEXT_LENGTH) {
  const characters = splitDiyTextCharacters(text);
  return characters.length <= maxLength ? text : characters.slice(0, maxLength).join('');
}

const LINE_BREAK_PATTERN = /\r?\n/;
const TEXT_LAYOUT_HORIZONTAL_PADDING = 8;
const EMOJI_WIDTH_RATIO = 1.35;

/** 以 UTF-16 宽度估算：中/日/韩全角约一倍字号，连续 ASCII/数字约 0.62 倍。 */
function measureTextWidth(text: string, fontSize: number) {
  let width = 0;
  for (const character of text) {
    // Variation selectors, emoji modifiers and ZWJ only modify the preceding
    // glyph; counting them as standalone characters makes a mixed line wrap
    // at the wrong place and lets the rendered emoji cross the text-box edge.
    if (/^[\uFE0E\uFE0F\u200D\u20E3\u{1F3FB}-\u{1F3FF}]$/u.test(character)) continue;
    if (/^[\u{1F000}-\u{1FAFF}\u2600-\u27BF]$/u.test(character)) {
      width += fontSize * EMOJI_WIDTH_RATIO;
      continue;
    }
    // Emoji and other supplementary symbols are rendered close to a full
    // em by native/SVG fonts. Treat them as full-width so the calculated
    // line never grows beyond the text box before the native glyph is drawn.
    width += /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6\u{1F000}-\u{1FAFF}\u2600-\u27BF]/u.test(character)
      ? fontSize
      : fontSize * 0.62;
  }
  return width;
}

/** 按显式换行与最大宽度分行；超宽连续字符按字符断行，空行保留。 */
function wrapSingleLine(line: string, fontSize: number, maxWidth: number) {
  if (line === '') return [''];
  // 含空格的混排也逐字符断行，避免超长数字/英文片段绕过宽度限制。
  const chunks = Array.from(line);
  const wrapped: string[] = [];
  let current = '';
  let currentWidth = 0;

  for (const chunk of chunks) {
    const chunkWidth = measureTextWidth(chunk, fontSize);
    if (current !== '' && currentWidth + chunkWidth > maxWidth) {
      wrapped.push(current);
      current = chunk;
      currentWidth = measureTextWidth(current, fontSize);
      continue;
    }
    current += chunk;
    currentWidth += chunkWidth;
  }

  if (current !== '') wrapped.push(current);
  return wrapped;
}

/** 建议宽度不小于一行：短文本让文本框收缩，长文本达到画布宽后自动换行。 */
export function createDiyTextLayout(params: {
  text: string;
  fontSize: number;
  maxWidth?: number;
}): DiyTextLayout {
  const maxWidth = Math.max(params.maxWidth ?? DIY_CANVAS_WIDTH, DIY_MIN_ELEMENT_SIZE);
  // 将边缘余量计入宽度预算，不能在断行后额外突破画布宽度。
  const contentWidth = Math.max(1, maxWidth - TEXT_LAYOUT_HORIZONTAL_PADDING);
  const sourceLines = limitDiyTextLength(params.text).split(LINE_BREAK_PATTERN);
  const lines = sourceLines.flatMap((line) => {
    if (measureTextWidth(line, params.fontSize) <= contentWidth) return [line];
    return wrapSingleLine(line, params.fontSize, contentWidth);
  });
  const longestLineWidth = Math.max(...lines.map((line) => measureTextWidth(line, params.fontSize)), 0);
  return {
    width: Math.min(maxWidth, Math.max(Math.ceil(longestLineWidth) + TEXT_LAYOUT_HORIZONTAL_PADDING, DIY_MIN_ELEMENT_SIZE)),
    height: Math.max(Math.ceil(lines.length * params.fontSize * DIY_TEXT_LINE_HEIGHT_RATIO), DIY_MIN_ELEMENT_SIZE),
    lines,
  };
}

/** 从持久化布局行恢复；无布局的旧草稿按共享规则即时推导。 */
export function getDiyTextLayout(element: DiyTextElement): DiyTextLayout {
  if (element.layoutLines) {
    const longestLineWidth = Math.max(...element.layoutLines.map((line) => measureTextWidth(line, element.fontSize)), 0);
    // Older drafts may have persisted lines using the previous emoji width
    // estimate. Reflow them at render time so an existing draft is corrected
    // immediately instead of waiting for the user to edit the text again.
    if (longestLineWidth + TEXT_LAYOUT_HORIZONTAL_PADDING > element.transform.width) {
      const reflowed = createDiyTextLayout({
        text: element.text,
        fontSize: element.fontSize,
        maxWidth: element.transform.width,
      });
      return {
        ...reflowed,
        width: element.transform.width,
        height: element.transform.height,
      };
    }
    return {
      width: element.transform.width,
      height: element.transform.height,
      lines: element.layoutLines,
      longestLineWidth: Math.ceil(longestLineWidth),
    };
  }

  const layout = createDiyTextLayout({
    text: element.text,
    fontSize: element.fontSize,
    maxWidth: element.boxMode === 'fixed' ? element.transform.width : DIY_CANVAS_WIDTH,
  });
  return { ...layout, width: element.transform.width, height: element.transform.height };
}
