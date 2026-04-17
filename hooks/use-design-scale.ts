import { useWindowDimensions } from 'react-native';

const DEFAULT_DESIGN_WIDTH = 375;
const DEFAULT_MIN_SCALE = 0.85;
const DEFAULT_MAX_SCALE = 1.12;

/**
 * 将数值限制在给定区间内。
 */
function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

/**
 * 基于设计稿宽度生成缩放因子。
 * 默认最小缩放按 320 宽手机兜底，避免小屏机型出现横向溢出。
 */
export function useDesignScale(options?: {
  designWidth?: number;
  minScale?: number;
  maxScale?: number;
}) {
  const { width, height } = useWindowDimensions();
  const designWidth = options?.designWidth ?? DEFAULT_DESIGN_WIDTH;
  const minScale = options?.minScale ?? DEFAULT_MIN_SCALE;
  const maxScale = options?.maxScale ?? DEFAULT_MAX_SCALE;
  const scale = clamp(width / designWidth, minScale, maxScale);

  /**
   * 按当前缩放比例转换设计稿尺寸。
   */
  const scaleSize = (value: number) => value * scale;

  return {
    width,
    height,
    scale,
    scaleSize,
    designWidth,
  };
}
