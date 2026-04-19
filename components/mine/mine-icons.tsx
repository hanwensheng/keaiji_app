import type { SvgProps } from 'react-native-svg';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

type IconProps = SvgProps & {
  size?: number;
  color?: string;
  secondaryColor?: string;
};

/**
 * 返回箭头。
 */
export function MineBackIcon({ size = 24, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      <Path d="M15 4L7 12L15 20" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * 右侧箭头。
 */
export function MineChevronIcon({ size = 18, color = '#B2B2B2', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none" {...rest}>
      <Path d="M6 3.5L11.5 9L6 14.5" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * 向下箭头。
 */
export function MineChevronDownIcon({ size = 16, color = '#8B8B8B', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none" {...rest}>
      <Path d="M4.5 6.5L8 10L11.5 6.5" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * 向上箭头。
 */
export function MineChevronUpIcon({ size = 16, color = '#8B8B8B', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none" {...rest}>
      <Path d="M4.5 9.5L8 6L11.5 9.5" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * 地址默认勾选图标。
 */
export function MineCheckCircleIcon({ size = 22, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 22 22" fill="none" {...rest}>
      <Circle cx="11" cy="11" r="9" fill={color} />
      <Path d="M7.6 11.2L9.65 13.2L14.25 8.8" stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * 地址未勾选图标。
 */
export function MineCircleIcon({ size = 22, color = '#D9D9D9', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 22 22" fill="none" {...rest}>
      <Circle cx="11" cy="11" r="8.25" stroke={color} strokeWidth={1.5} />
    </Svg>
  );
}

/**
 * 设置图标。
 */
export function MineSettingsIcon({ size = 22, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 22 22" fill="none" {...rest}>
      <Path d="M6.2 17.1H15.8" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
      <Path d="M4.8 11H17.2" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
      <Path d="M7.4 4.9H14.6" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
      <Circle cx="8.6" cy="17.1" r="1.7" fill="#FFFFFF" stroke={color} strokeWidth={1.6} />
      <Circle cx="13.7" cy="11" r="1.7" fill="#FFFFFF" stroke={color} strokeWidth={1.6} />
      <Circle cx="10.3" cy="4.9" r="1.7" fill="#FFFFFF" stroke={color} strokeWidth={1.6} />
    </Svg>
  );
}

/**
 * 地址图标。
 */
export function MineAddressIcon({ size = 20, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none" {...rest}>
      <Path
        d="M10 17C12.8 13.6 14.2 11.1 14.2 8.8C14.2 6.5 12.3 4.7 10 4.7C7.7 4.7 5.8 6.5 5.8 8.8C5.8 11.1 7.2 13.6 10 17Z"
        stroke={color}
        strokeWidth={1.6}
      />
      <Circle cx="10" cy="8.7" r="1.5" stroke={color} strokeWidth={1.5} />
    </Svg>
  );
}

/**
 * 优惠券图标。
 */
export function MineCouponIcon({ size = 20, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none" {...rest}>
      <Path
        d="M3.5 6.8C4.7 6.8 5.7 5.8 5.7 4.6H14.3C14.3 5.8 15.3 6.8 16.5 6.8V13.2C15.3 13.2 14.3 14.2 14.3 15.4H5.7C5.7 14.2 4.7 13.2 3.5 13.2V6.8Z"
        stroke={color}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
      <Path d="M10 5.3V14.7" stroke={color} strokeWidth={1.4} strokeDasharray="1.6 1.6" />
    </Svg>
  );
}

/**
 * 邀请礼物图标。
 */
export function MineGiftIcon({ size = 20, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none" {...rest}>
      <Rect x="3.7" y="8" width="12.6" height="8.3" rx="1.5" stroke={color} strokeWidth={1.6} />
      <Rect x="3" y="5.4" width="14" height="3" rx="1.5" stroke={color} strokeWidth={1.6} />
      <Path d="M10 5.4V16.3" stroke={color} strokeWidth={1.5} />
      <Path d="M10 5.4C10 3.7 8.8 2.9 7.7 3.1C6.6 3.3 6 4.9 7.2 5.7C8 6.2 9 6 10 5.4Z" stroke={color} strokeWidth={1.4} />
      <Path d="M10 5.4C10 3.7 11.2 2.9 12.3 3.1C13.4 3.3 14 4.9 12.8 5.7C12 6.2 11 6 10 5.4Z" stroke={color} strokeWidth={1.4} />
    </Svg>
  );
}

/**
 * 客服图标。
 */
export function MineServiceIcon({ size = 20, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none" {...rest}>
      <Path
        d="M5.1 10.2V9.4C5.1 6.7 7.3 4.5 10 4.5C12.7 4.5 14.9 6.7 14.9 9.4V10.2"
        stroke={color}
        strokeWidth={1.6}
        strokeLinecap="round"
      />
      <Rect x="4" y="9.2" width="2.6" height="4.6" rx="1.3" stroke={color} strokeWidth={1.6} />
      <Rect x="13.4" y="9.2" width="2.6" height="4.6" rx="1.3" stroke={color} strokeWidth={1.6} />
      <Path d="M10 15.7H12.8C13.5 15.7 14 15.2 14 14.5V13.8" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * 订单图标。
 */
export function MineOrderIcon({ size = 20, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none" {...rest}>
      <Rect x="4" y="5.2" width="12" height="10.8" rx="2" stroke={color} strokeWidth={1.6} />
      <Path d="M7 3.8V6.2M13 3.8V6.2M6.5 9.1H13.5M6.5 11.9H11.2" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * 待付款图标。
 */
export function MinePendingPaymentIcon({ size = 22, color = '#3A3A3A', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 22 22" fill="none" {...rest}>
      <Rect x="4" y="5" width="12" height="12" rx="2.2" stroke={color} strokeWidth={1.6} />
      <Path d="M7 5V3.8M13 5V3.8M6.8 9.1H13.2" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
      <Path d="M11 10V13.6L13 14.7" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * 待发货图标。
 */
export function MinePendingShipmentIcon({ size = 22, color = '#3A3A3A', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 22 22" fill="none" {...rest}>
      <Rect x="3.7" y="6" width="9.4" height="8.6" rx="1.8" stroke={color} strokeWidth={1.6} />
      <Path d="M13.1 8H15.4L17.8 10.6V14.6H13.1V8Z" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      <Circle cx="7.1" cy="16.3" r="1.3" stroke={color} strokeWidth={1.5} />
      <Circle cx="15.8" cy="16.3" r="1.3" stroke={color} strokeWidth={1.5} />
    </Svg>
  );
}

/**
 * 待收货图标。
 */
export function MinePendingReceiveIcon({ size = 22, color = '#3A3A3A', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 22 22" fill="none" {...rest}>
      <Path d="M4.5 9.2L11 5.4L17.5 9.2L11 13L4.5 9.2Z" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      <Path d="M4.5 9.2V15.2L11 19L17.5 15.2V9.2" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      <Path d="M11 13V19" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * 已完成图标。
 */
export function MineCompletedOrderIcon({ size = 22, color = '#3A3A3A', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 22 22" fill="none" {...rest}>
      <Rect x="4.5" y="5" width="13" height="12" rx="2.2" stroke={color} strokeWidth={1.6} />
      <Path d="M8 11L10.1 13.1L14.3 8.9" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * 编辑图标。
 */
export function MineEditIcon({ size = 18, color = '#666666', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none" {...rest}>
      <Path d="M3.8 12.8L12.1 4.5L13.5 5.9L5.2 14.2L3.5 14.5L3.8 12.8Z" stroke={color} strokeWidth={1.5} />
      <Path d="M10.9 5.7L12.3 7.1" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
      <Path d="M3.5 15H14.5" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * 微信图标。
 */
export function MineWechatIcon({
  size = 20,
  color = '#FFFFFF',
  secondaryColor = '#27C33A',
  ...rest
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none" {...rest}>
      <Circle cx="10" cy="10" r="9" fill={secondaryColor} />
      <Path
        d="M6.1 9.2C6.1 7.3 7.9 5.9 10.1 5.9C12.3 5.9 14.1 7.3 14.1 9.2C14.1 11.1 12.3 12.5 10.1 12.5H9.5L7.5 13.7L7.9 12.2C6.8 11.6 6.1 10.5 6.1 9.2Z"
        fill={color}
      />
      <Circle cx="8.6" cy="8.8" r="0.55" fill={secondaryColor} />
      <Circle cx="11.6" cy="8.8" r="0.55" fill={secondaryColor} />
    </Svg>
  );
}
