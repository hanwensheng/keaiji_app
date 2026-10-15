import { DIY_CANVAS_WIDTH, DIY_MAX_TEXT_LENGTH, DIY_MIN_ELEMENT_SIZE, DIY_TEXT_LINE_HEIGHT_RATIO } from './constants';
import type { DiyTextElement } from './types';

export type DiyTextLayout = {
  width: number;
  height: number;
  lines: string[];
  longestLineWidth?: number;
};

/** 按 UTF-16 单元截断，同时避免留下孤立代理项。 */
export function limitDiyTextLength(text: string, maxLength = DIY_MAX_TEXT_LENGTH) {
  if (text.length <= maxLength) return text;
  let result = text.slice(0, maxLength);
  const last = result.charCodeAt(result.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) result = result.slice(0, -1);
  return result;
}

const LINE_BREAK_PATTERN = /\r?\n/;

/** 以 UTF-16 宽度估算：中/日/韩全角约一倍字号，连续 ASCII/数字约 0.62 倍。 */
function measureTextWidth(text: string, fontSize: number) {
  let width = 0;
  for (const character of text) {
    width += /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(character)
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
  const contentWidth = Math.max(1, maxWidth - 2);
  const sourceLines = limitDiyTextLength(params.text).split(LINE_BREAK_PATTERN);
  const lines = sourceLines.flatMap((line) => {
    if (measureTextWidth(line, params.fontSize) <= contentWidth) return [line];
    return wrapSingleLine(line, params.fontSize, contentWidth);
  });
  const longestLineWidth = Math.max(...lines.map((line) => measureTextWidth(line, params.fontSize)), 0);
  return {
    width: Math.min(maxWidth, Math.max(Math.ceil(longestLineWidth) + 2, DIY_MIN_ELEMENT_SIZE)),
    height: Math.max(Math.ceil(lines.length * params.fontSize * DIY_TEXT_LINE_HEIGHT_RATIO), DIY_MIN_ELEMENT_SIZE),
    lines,
  };
}

/** 从持久化布局行恢复；无布局的旧草稿按共享规则即时推导。 */
export function getDiyTextLayout(element: DiyTextElement): DiyTextLayout {
  if (element.layoutLines) {
    const longestLineWidth = Math.max(...element.layoutLines.map((line) => measureTextWidth(line, element.fontSize)), 0);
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
