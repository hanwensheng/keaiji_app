import type { SvgProps } from 'react-native-svg';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

type IconProps = SvgProps & {
  size?: number;
  color?: string;
  secondaryColor?: string;
};

export function OrderWechatIcon({ size = 18, color = '#27C33A', secondaryColor = '#FFFFFF', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" fill="none" {...rest}>
      <Path
        d="M20.7577 11.5166C21.0707 11.5166 21.3793 11.5395 21.685 11.5727C20.8522 7.73493 16.705 4.88281 11.9717 4.88281C6.67939 4.88281 2.34399 8.45258 2.34399 12.9851C2.34399 15.601 3.78666 17.7495 6.19655 19.4159L5.23378 22.2825L8.59905 20.612C9.80399 20.8475 10.7697 21.0904 11.9717 21.0904C12.2736 21.0904 12.5726 21.0757 12.8702 21.0521C12.6819 20.4156 12.5726 19.7482 12.5726 19.0564C12.5727 14.8945 16.1845 11.5166 20.7577 11.5166ZM15.5821 8.93325C16.3071 8.93325 16.787 9.40576 16.787 10.1227C16.787 10.8366 16.3071 11.3151 15.5821 11.3151C14.86 11.3151 14.1364 10.8366 14.1364 10.1227C14.1364 9.40576 14.86 8.93325 15.5821 8.93325ZM8.84416 11.315C8.12206 11.315 7.39407 10.8366 7.39407 10.1227C7.39407 9.40573 8.12206 8.93322 8.84416 8.93322C9.56547 8.93322 10.0461 9.40573 10.0461 10.1227C10.0461 10.8366 9.56547 11.315 8.84416 11.315ZM29.5452 18.9419C29.5452 15.1329 25.6933 12.0283 21.3675 12.0283C16.787 12.0283 13.1796 15.1329 13.1796 18.9419C13.1796 22.7565 16.787 25.8544 21.3675 25.8544C22.3259 25.8544 23.2931 25.6167 24.2558 25.3775L26.8969 26.8083L26.1725 24.428C28.1055 22.9927 29.5452 21.0904 29.5452 18.9419ZM18.7125 17.7495C18.2334 17.7495 17.7498 17.2777 17.7498 16.7963C17.7498 16.3216 18.2334 15.8439 18.7125 15.8439C19.4405 15.8439 19.9175 16.3216 19.9175 16.7963C19.9175 17.2777 19.4405 17.7495 18.7125 17.7495ZM24.0077 17.7495C23.5323 17.7495 23.0516 17.2777 23.0516 16.7963C23.0516 16.3216 23.5323 15.8439 24.0077 15.8439C24.7298 15.8439 25.2127 16.3216 25.2127 16.7963C25.2127 17.2777 24.7298 17.7495 24.0077 17.7495Z"
        fill={color || secondaryColor}
      />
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
