import type { SvgProps } from 'react-native-svg';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

type IconProps = SvgProps & {
  size?: number;
  color?: string;
  secondaryColor?: string;
};

export function OrderWechatIcon({ size = 18, color = '#27C33A', secondaryColor = '#FFFFFF', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none" {...rest}>
      <Circle cx="9" cy="9" r="8" fill={color} />
      <Path
        d="M5.5 8.3C5.5 6.7 6.9 5.6 8.7 5.6C10.5 5.6 11.9 6.7 11.9 8.3C11.9 9.9 10.5 11 8.7 11H8.2L6.4 12L6.8 10.8C6 10.4 5.5 9.5 5.5 8.3Z"
        fill={secondaryColor}
      />
      <Circle cx="7.7" cy="8.2" r="0.5" fill={color} />
      <Circle cx="9.9" cy="8.2" r="0.5" fill={color} />
    </Svg>
  );
}

export function OrderAddressAddIcon({ size = 18, color = '#555555', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none" {...rest}>
      <Path
        d="M9 15.4C11.6 12.2 12.9 9.9 12.9 7.8C12.9 5.7 11.2 4.1 9 4.1C6.8 4.1 5.1 5.7 5.1 7.8C5.1 9.9 6.4 12.2 9 15.4Z"
        stroke={color}
        strokeWidth={1.4}
      />
      <Circle cx="9" cy="7.7" r="1.3" stroke={color} strokeWidth={1.2} />
      <Path d="M13.2 4.6V8M14.9 6.3H11.5" stroke={color} strokeWidth={1.3} strokeLinecap="round" />
    </Svg>
  );
}

export function OrderCustomizingIcon({ size = 14, color = '#6C6C6C', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 14 14" fill="none" {...rest}>
      <Path
        d="M4 10.8L2.2 9L4.4 6.8L6.2 8.6M7.8 7L5.9 5.1L8.2 2.8C8.8 2.2 9.8 2.2 10.4 2.8L11.2 3.6C11.8 4.2 11.8 5.2 11.2 5.8L8.9 8.1"
        stroke={color}
        strokeWidth={1.3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path d="M8.8 8L6.4 10.4L3.6 10.8L4 8L6.4 5.6" stroke={color} strokeWidth={1.3} strokeLinejoin="round" />
    </Svg>
  );
}

export function OrderDeliveredIcon({ size = 14, color = '#4F8BF8', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 14 14" fill="none" {...rest}>
      <Rect x="1.7" y="3.2" width="6.7" height="5.8" rx="1.2" stroke={color} strokeWidth={1.2} />
      <Path d="M8.4 4.7H10L11.8 6.6V9H8.4V4.7Z" stroke={color} strokeWidth={1.2} strokeLinejoin="round" />
      <Circle cx="4.1" cy="10.2" r="0.9" fill={color} />
      <Circle cx="9.7" cy="10.2" r="0.9" fill={color} />
    </Svg>
  );
}

export function OrderInfoCircleIcon({ size = 16, color = '#999999', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none" {...rest}>
      <Circle cx="8" cy="8" r="6.6" stroke={color} strokeWidth={1.2} />
      <Path d="M8 7V10.2" stroke={color} strokeWidth={1.4} strokeLinecap="round" />
      <Circle cx="8" cy="4.8" r="0.8" fill={color} />
    </Svg>
  );
}

export function OrderSuccessIcon({ size = 72, color = '#222222', secondaryColor = '#FFFFFF', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 72 72" fill="none" {...rest}>
      <Circle cx="36" cy="36" r="34" fill={color} />
      <Path d="M21 36.5L31.8 47L51.2 27.8" stroke={secondaryColor} strokeWidth={4.4} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function OrderStarIcon({
  size = 22,
  color = '#FF5C68',
  secondaryColor = '#FFFFFF',
  filled = false,
  ...rest
}: IconProps & { filled?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 22 22" fill="none" {...rest}>
      <Path
        d="M11 3.2L13.28 7.82L18.38 8.56L14.69 12.16L15.56 17.24L11 14.84L6.44 17.24L7.31 12.16L3.62 8.56L8.72 7.82L11 3.2Z"
        fill={filled ? color : secondaryColor}
        stroke={color}
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
    </Svg>
  );
}
