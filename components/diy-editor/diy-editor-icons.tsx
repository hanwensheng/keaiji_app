import type { SvgProps } from 'react-native-svg';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

/**
 * 通用图标属性。
 */
type IconProps = SvgProps & {
  /** 图标尺寸。 */
  size?: number;
  /** 图标颜色。 */
  color?: string;
};

/**
 * 返回按钮图标。
 */
export function DiyBackIcon({ size = 24, color = '#15171E', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      <Path
        d="M15.5 4L8 12L15.5 20"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * 顶部右侧辅助图标。
 * 用于还原设计稿里标题栏右侧的 16x16 灰色提示图形。
 */
export function DiyHeaderSceneIcon({ size = 16, color = '#666666', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none" {...rest}>
      <Path
        d="M4 3.25H10.75C11.44 3.25 12 3.81 12 4.5V11.5C12 12.19 11.44 12.75 10.75 12.75H4C3.31 12.75 2.75 12.19 2.75 11.5V4.5C2.75 3.81 3.31 3.25 4 3.25Z"
        stroke={color}
        strokeWidth={1.3}
      />
      <Path
        d="M6.25 5.75H10"
        stroke={color}
        strokeWidth={1.3}
        strokeLinecap="round"
      />
      <Path
        d="M6.25 8H10"
        stroke={color}
        strokeWidth={1.3}
        strokeLinecap="round"
      />
      <Path
        d="M6.25 10.25H8.75"
        stroke={color}
        strokeWidth={1.3}
        strokeLinecap="round"
      />
      <Circle cx="4.75" cy="5.75" r="0.9" fill={color} />
      <Circle cx="4.75" cy="8" r="0.9" fill={color} />
      <Circle cx="4.75" cy="10.25" r="0.9" fill={color} />
    </Svg>
  );
}

/**
 * 图片工具图标。
 */
export function DiyImageIcon({ size = 24, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      <Rect x="4" y="5" width="16" height="14" rx="3" stroke={color} strokeWidth={1.8} />
      <Circle cx="9" cy="10" r="1.6" fill={color} />
      <Path
        d="M7 16L11.5 12L14.6 14.8L17 12.5L20 16"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * 抠图工具图标。
 */
export function DiyCutoutIcon({ size = 24, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      <Path
        d="M6 8C6 6.895 6.895 6 8 6C9.105 6 10 6.895 10 8V16C10 17.105 10.895 18 12 18C13.105 18 14 17.105 14 16V8C14 6.895 14.895 6 16 6C17.105 6 18 6.895 18 8"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path d="M6 12H18" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * 文字工具图标。
 */
export function DiyTextIcon({ size = 24, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      <Path d="M6 7H18" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
      <Path d="M12 7V18" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
      <Path d="M8 18H16" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * 贴纸工具图标。
 */
export function DiyStickerIcon({ size = 24, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      <Path
        d="M12 4L14.5 9L20 9.8L16 13.7L17 19.2L12 16.5L7 19.2L8 13.7L4 9.8L9.5 9L12 4Z"
        stroke={color}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * 图层工具图标。
 */
export function DiyLayersIcon({ size = 24, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      <Path
        d="M12 5L19 9L12 13L5 9L12 5Z"
        stroke={color}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <Path d="M5 13L12 17L19 13" stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
      <Path d="M5 17L12 21L19 17" stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * 保存图标。
 */
export function DiySaveIcon({ size = 18, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none" {...rest}>
      <Path
        d="M4 3.5H12.5L14.5 5.5V14.5H4V3.5Z"
        stroke={color}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <Path d="M6 3.5V7.5H11.5V3.5" stroke={color} strokeWidth={1.5} />
      <Rect x="6.2" y="10.2" width="6" height="4" rx="1" stroke={color} strokeWidth={1.2} />
    </Svg>
  );
}

/**
 * 撤销图标。
 */
export function DiyUndoIcon({ size = 18, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none" {...rest}>
      <Path
        d="M7.5 5L4 8.5L7.5 12"
        stroke={color}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M5 8.5H10.2C12.85 8.5 15 10.65 15 13.3"
        stroke={color}
        strokeWidth={1.6}
        strokeLinecap="round"
      />
    </Svg>
  );
}

/**
 * 重做图标。
 */
export function DiyRedoIcon({ size = 18, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none" {...rest}>
      <Path
        d="M10.5 5L14 8.5L10.5 12"
        stroke={color}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M13 8.5H7.8C5.15 8.5 3 10.65 3 13.3"
        stroke={color}
        strokeWidth={1.6}
        strokeLinecap="round"
      />
    </Svg>
  );
}

/**
 * 展开箭头图标。
 */
export function DiyChevronDownIcon({ size = 18, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none" {...rest}>
      <Path
        d="M5 7L9 11L13 7"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * 删除图标。
 */
export function DiyTrashIcon({ size = 18, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none" {...rest}>
      <Path d="M4 5H14" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
      <Path d="M6 5V14H12V5" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      <Path d="M7.2 5V3.6H10.8V5" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      <Path d="M8 8V12" stroke={color} strokeWidth={1.4} strokeLinecap="round" />
      <Path d="M10 8V12" stroke={color} strokeWidth={1.4} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * 可见图标。
 */
export function DiyEyeIcon({ size = 18, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none" {...rest}>
      <Path
        d="M2.5 9C3.7 6.5 6 5 9 5C12 5 14.3 6.5 15.5 9C14.3 11.5 12 13 9 13C6 13 3.7 11.5 2.5 9Z"
        stroke={color}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <Circle cx="9" cy="9" r="2" stroke={color} strokeWidth={1.5} />
    </Svg>
  );
}

/**
 * 不可见图标。
 */
export function DiyEyeOffIcon({ size = 18, color = '#999999', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none" {...rest}>
      <Path
        d="M2.5 9C3.7 6.5 6 5 9 5C12 5 14.3 6.5 15.5 9C14.3 11.5 12 13 9 13C6 13 3.7 11.5 2.5 9Z"
        stroke={color}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <Path d="M4 14L14 4" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * 锁定图标。
 */
export function DiyLockIcon({ size = 18, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none" {...rest}>
      <Rect x="4" y="8" width="10" height="7" rx="2" stroke={color} strokeWidth={1.5} />
      <Path
        d="M6.5 8V6.8C6.5 5.25 7.75 4 9.3 4C10.85 4 12.1 5.25 12.1 6.8V8"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
    </Svg>
  );
}

/**
 * 解锁图标。
 */
export function DiyUnlockIcon({ size = 18, color = '#999999', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none" {...rest}>
      <Rect x="4" y="8" width="10" height="7" rx="2" stroke={color} strokeWidth={1.5} />
      <Path
        d="M6.5 8V6.8C6.5 5.25 7.75 4 9.3 4C10.3 4 11.2 4.52 11.68 5.3"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
    </Svg>
  );
}
