import type { SvgProps } from 'react-native-svg';
import Svg, { Circle, Path, Rect, SvgXml } from 'react-native-svg';

import { AddLocationIcon as SharedAddLocationIcon } from '@/components/ui/app-illustrations';

type IconProps = SvgProps & {
  size?: number;
  color?: string;
  secondaryColor?: string;
};

const ORDER_CUSTOMIZING_BANNER_ICON_SVG = `
<svg width="12" height="12" viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg">
<g clip-path="url(#clip0_973_7896)">
<path d="M9.70005 5.9998L11.5501 4.1498C12.0501 3.6498 12.0501 2.8498 11.5501 2.3998L9.60005 0.449805C9.15005 -0.000195317 8.30005 -0.000195317 7.85005 0.449805L6.00005 2.2998L4.15005 0.449805C3.70005 -0.000195317 2.85005 -0.000195317 2.40005 0.449805L0.450054 2.3998C-0.0499457 2.8998 -0.0499457 3.6998 0.450054 4.1498L2.30005 5.9998L1.50005 6.7498C1.35005 6.89981 1.25005 7.04981 1.20005 7.24981L0.100054 10.2998C-0.0499457 10.6998 0.0500542 11.0998 0.250054 11.3998C0.500054 11.6998 0.850054 11.8998 1.25005 11.8998C1.40005 11.8998 1.50005 11.8998 1.65005 11.8498L4.70005 10.7498C4.90005 10.6998 5.05005 10.5998 5.20005 10.4498L5.95005 9.69981L7.80005 11.5498C8.05005 11.7998 8.35005 11.8998 8.70005 11.8998C9.05005 11.8998 9.35005 11.7498 9.60005 11.5498L11.5501 9.5998C12.0501 9.0998 12.0501 8.2998 11.5501 7.8498L9.70005 5.9998ZM8.75005 1.0498C8.80005 1.0498 8.90005 1.0998 8.95005 1.0998L10.9001 3.0498C11.0001 3.1498 11.0001 3.2998 10.9001 3.3998L10.2001 4.0998L7.90005 1.7998L8.60005 1.0998C8.60005 1.0998 8.65005 1.0498 8.75005 1.0498ZM2.35005 4.6498L3.25005 3.7498C3.40005 3.5998 3.40005 3.3498 3.25005 3.1998C3.10005 3.0498 2.85005 3.0498 2.70005 3.1998L1.80005 4.0998L1.15005 3.4498C1.05005 3.3498 1.05005 3.1998 1.15005 3.0998L3.10005 1.1498C3.15005 1.0998 3.20005 1.0998 3.30005 1.0998C3.40005 1.0998 3.45005 1.1498 3.50005 1.1498L5.30005 2.9998L3.00005 5.2998L2.35005 4.6498ZM4.55005 9.7998C4.55005 9.7998 4.50005 9.8498 4.45005 9.8498L1.40005 10.9498C1.30005 10.9998 1.20005 10.9498 1.15005 10.8498C1.10005 10.7998 1.10005 10.7498 1.10005 10.6498L2.20005 7.5998C2.20005 7.5498 2.25005 7.54981 2.25005 7.4998L3.35005 6.39981L6.35005 3.3998L7.35005 2.3998L9.65005 4.6998L8.65005 5.6998L5.65005 8.69981L4.55005 9.7998ZM10.8501 8.89981L8.90005 10.8498C8.80005 10.9498 8.65005 10.9498 8.55005 10.8498L7.90005 10.1998L8.80005 9.2998C8.95005 9.14981 8.95005 8.89981 8.80005 8.74981C8.65005 8.5998 8.40005 8.5998 8.25005 8.74981L7.35005 9.64981L6.70005 8.99981L9.00005 6.69981L10.8501 8.5498C10.9501 8.64981 10.9501 8.7998 10.8501 8.89981Z" fill="#222222"/>
</g>
<defs>
<clipPath id="clip0_973_7896">
<rect width="12" height="12" fill="white"/>
</clipPath>
</defs>
</svg>
`;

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
  return <SharedAddLocationIcon size={size} {...rest} />;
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

export function OrderCustomizingBannerIcon({ size = 12, ...rest }: IconProps) {
  return <SvgXml xml={ORDER_CUSTOMIZING_BANNER_ICON_SVG} width={size} height={size} {...rest} />;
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
