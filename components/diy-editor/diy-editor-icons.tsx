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
 * 顶部帮助图标。
 */
export function DiyHelpCircleIcon({ size = 18, color = '#666666', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none" {...rest}>
      <Circle cx="9" cy="9" r="6.75" stroke={color} strokeWidth={1.5} />
      <Path
        d="M7.35 6.95C7.35 5.95 8.1 5.2 9.15 5.2C10.2 5.2 10.95 5.9 10.95 6.9C10.95 7.55 10.65 7.95 10.1 8.35C9.55 8.75 9.2 9.05 9.2 9.8"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx="9.05" cy="12.4" r="0.8" fill={color} />
    </Svg>
  );
}

/**
 * 图片工具图标。
 */
export function DiyImageIcon({ size = 24, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 20" fill="none" {...rest}>
      <Path
        d="M20.5154 11.8194V14.4355C20.5154 15.2482 20.191 16.0277 19.6136 16.6024C19.0363 17.1771 18.2532 17.5 17.4367 17.5H6.09408C5.27756 17.5 4.49448 17.1771 3.91711 16.6024C3.33974 16.0277 3.01538 15.2482 3.01538 14.4355V5.56452C3.01538 4.75176 3.33974 3.97228 3.91711 3.39758C4.49448 2.82287 5.27756 2.5 6.09408 2.5H17.4367C18.2532 2.5 19.0363 2.82287 19.6136 3.39758C20.191 3.97228 20.5154 4.75176 20.5154 5.56452V11.8194ZM19.2191 10.8113V5.56452C19.2191 5.09397 19.0313 4.6427 18.697 4.30997C18.3628 3.97725 17.9094 3.79032 17.4367 3.79032H6.09408C5.62136 3.79032 5.168 3.97725 4.83373 4.30997C4.49947 4.6427 4.31168 5.09397 4.31168 5.56452V14.4355C4.31168 14.906 4.49947 15.3573 4.83373 15.69C5.168 16.0228 5.62136 16.2097 6.09408 16.2097H7.44952L13.4797 10.3202C13.9302 9.88047 14.5054 9.58914 15.1276 9.48557C15.7499 9.38201 16.389 9.47122 16.9587 9.74113L19.2191 10.8113ZM19.2191 12.2403L16.4013 10.9056C16.0714 10.7495 15.7013 10.698 15.341 10.7582C14.9808 10.8183 14.6478 10.9872 14.3871 11.2419L9.3008 16.2097H17.4367C17.9094 16.2097 18.3628 16.0228 18.697 15.69C19.0313 15.3573 19.2191 14.906 19.2191 14.4355V12.2403Z"
        fill={color}
      />
      <Path
        d="M8.25008 10.0002C8.80262 10.0002 9.33252 9.78067 9.72322 9.38997C10.1139 8.99927 10.3334 8.46936 10.3334 7.91683C10.3334 7.36429 10.1139 6.83439 9.72322 6.44369C9.33252 6.05299 8.80262 5.8335 8.25008 5.8335C7.69755 5.8335 7.16764 6.05299 6.77694 6.44369C6.38624 6.83439 6.16675 7.36429 6.16675 7.91683C6.16675 8.46936 6.38624 8.99927 6.77694 9.38997C7.16764 9.78067 7.69755 10.0002 8.25008 10.0002ZM8.25008 8.80969C8.01328 8.80969 7.78618 8.71562 7.61874 8.54817C7.45129 8.38073 7.35722 8.15363 7.35722 7.91683C7.35722 7.68003 7.45129 7.45293 7.61874 7.28548C7.78618 7.11804 8.01328 7.02397 8.25008 7.02397C8.48688 7.02397 8.71398 7.11804 8.88143 7.28548C9.04887 7.45293 9.14294 7.68003 9.14294 7.91683C9.14294 8.15363 9.04887 8.38073 8.88143 8.54817C8.71398 8.71562 8.48688 8.80969 8.25008 8.80969Z"
        fill={color}
      />
    </Svg>
  );
}

/**
 * 抠图工具图标。
 */
export function DiyCutoutIcon({ size = 24, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none" {...rest}>
      <Path
        d="M7.01562 11.7538C7.01562 12.1846 7.32332 12.4923 7.75409 12.4923C8.18486 12.4923 8.49255 12.1846 8.49255 11.7538C8.49255 11.3231 8.18486 11.0154 7.75409 11.0154C7.32332 11.0154 7.01563 11.3231 7.01562 11.7538Z"
        fill={color}
      />
      <Path
        d="M13.5998 4.80017C13.3678 4.71316 12.9834 4.75514 12.8798 5.12017C12.7762 5.4852 12.9997 5.777 13.1998 5.84017C14.369 6.2094 14.7076 6.64614 14.7076 7.01537C14.7076 7.56922 13.723 8.12307 12.2461 8.4923V2.52307C12.2461 1.96922 11.8153 1.53845 11.2615 1.53845H4.30762C3.75377 1.53845 3.323 1.96922 3.26146 2.52307V8.36922C2.03069 7.99999 1.29223 7.50768 1.29223 7.01537C1.35377 6.76922 1.47685 6.58461 1.66146 6.46153L2.09223 6.83076C2.27685 6.95384 2.46146 6.95384 2.58454 6.76922C2.64608 6.67691 2.64608 6.58461 2.64608 6.52307L2.523 5.10768C2.523 4.92307 2.33839 4.79999 2.15377 4.79999L0.676848 4.92307C0.61531 4.92307 0.535973 4.98053 0.492233 5.04614C0.369156 5.23076 0.369156 5.41537 0.492233 5.53845L0.861463 5.84614C0.492233 6.15384 0.307617 6.58461 0.307617 7.01537C0.307617 8.06153 1.47685 8.92307 3.26146 9.41537V13.4769C3.26146 14.0308 3.69223 14.4615 4.24608 14.4615H11.1999C11.7538 14.4615 12.1845 14.0308 12.1845 13.4769V9.53845C14.2768 9.04614 15.6307 8.12307 15.6307 7.01537C15.6922 6.0923 15.0767 5.35402 13.5998 4.80017ZM11.1999 13.4769H4.30762V9.66153C5.53839 9.90768 6.76916 10.0308 8.06146 10.0308C9.16916 10.0308 10.2153 9.96922 11.2615 9.78461L11.1999 13.4769ZM11.1999 8.73845C10.1538 8.92307 9.04608 9.04614 7.99992 8.98461C6.76915 8.98461 5.47685 8.86153 4.24608 8.61538V2.52307H11.1999V8.73845Z"
        fill={color}
      />
    </Svg>
  );
}

/**
 * 文字工具图标。
 */
export function DiyTextIcon({ size = 24, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 20" fill="none" {...rest}>
      <Path
        d="M16.281 18.2311H7.64402C5.56502 18.2311 3.87402 16.5401 3.87402 14.4611V5.86912C3.87402 3.79012 5.56502 2.09912 7.64402 2.09912H16.282C18.361 2.09912 20.052 3.79012 20.052 5.86912V14.4621C20.051 16.5401 18.36 18.2311 16.281 18.2311ZM7.64402 3.49912C6.33702 3.49912 5.27402 4.56212 5.27402 5.86912V14.4621C5.27402 15.7691 6.33702 16.8321 7.64402 16.8321H16.282C17.589 16.8321 18.652 15.7691 18.652 14.4621V5.86912C18.652 4.56212 17.589 3.49912 16.282 3.49912H7.64402Z"
        fill={color}
      />
      <Path
        d="M15.0581 6.48779H8.81206C8.42506 6.48779 8.11206 6.80079 8.11206 7.18779C8.11206 7.57479 8.42506 7.88779 8.81206 7.88779H11.2351V13.5058C11.2351 13.8928 11.5481 14.2058 11.9351 14.2058C12.3221 14.2058 12.6351 13.8928 12.6351 13.5058V7.88779H15.0581C15.4451 7.88779 15.7581 7.57479 15.7581 7.18779C15.7581 6.80079 15.4451 6.48779 15.0581 6.48779Z"
        fill={color}
      />
    </Svg>
  );
}

/**
 * 文字颜色图标。
 */
export function DiyTextColorIcon({ size = 24, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      <Path
        d="M8 5.5L15.5 13C16.9 14.4 16.9 16.6 15.5 18C14.1 19.4 11.9 19.4 10.5 18L3 10.5L8 5.5Z"
        stroke={color}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
      <Path d="M10.5 8L15.8 2.7" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
      <Path d="M14.8 1.9L18.1 5.2" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
      <Path d="M4 19.5H20" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * 复制图标。
 */
export function DiyDuplicateIcon({ size = 24, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      <Rect x="8" y="7" width="10" height="10" rx="2" stroke={color} strokeWidth={1.7} />
      <Path
        d="M6 14H5C3.9 14 3 13.1 3 12V6C3 4.9 3.9 4 5 4H11C12.1 4 13 4.9 13 6V7"
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * 水平翻转图标。
 */
export function DiyFlipHorizontalIcon({ size = 24, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      <Path d="M12 4V20" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
      <Path d="M9 7L4 12L9 17V7Z" fill={color} fillOpacity={0.2} stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
      <Path d="M15 7L20 12L15 17V7Z" fill={color} stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * 垂直翻转图标。
 */
export function DiyFlipVerticalIcon({ size = 24, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      <Path d="M4 12H20" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
      <Path d="M7 9L12 4L17 9H7Z" fill={color} fillOpacity={0.2} stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
      <Path d="M7 15L12 20L17 15H7Z" fill={color} stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * 置顶图标。
 */
export function DiyBringToFrontIcon({ size = 24, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      <Path d="M6 6H18" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
      <Path d="M12 18V8" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
      <Path d="M8.5 11.5L12 8L15.5 11.5" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * 置底图标。
 */
export function DiySendToBackIcon({ size = 24, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
      <Path d="M6 18H18" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
      <Path d="M12 6V16" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
      <Path d="M8.5 12.5L12 16L15.5 12.5" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * 贴纸工具图标。
 */
export function DiyStickerIcon({ size = 24, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 28 28" fill="none" {...rest}>
      <Path
        d="M9.62085 16.5831C9.62085 17.4176 9.78522 18.2439 10.1046 19.0149C10.4239 19.7859 10.892 20.4864 11.4821 21.0765C12.0721 21.6666 12.7727 22.1347 13.5436 22.454C14.3146 22.7733 15.141 22.9377 15.9755 22.9377C16.8099 22.9377 17.6363 22.7733 18.4072 22.454C19.1782 22.1347 19.8788 21.6666 20.4688 21.0765C21.0589 20.4864 21.527 19.7859 21.8463 19.0149C22.1657 18.2439 22.33 17.4176 22.33 16.5831C22.33 15.7486 22.1657 14.9223 21.8463 14.1513C21.527 13.3803 21.0589 12.6798 20.4688 12.0897C19.8788 11.4997 19.1782 11.0316 18.4072 10.7122C17.6363 10.3929 16.8099 10.2285 15.9755 10.2285C15.141 10.2285 14.3146 10.3929 13.5436 10.7122C12.7727 11.0316 12.0721 11.4997 11.4821 12.0897C10.892 12.6798 10.4239 13.3803 10.1046 14.1513C9.78522 14.9223 9.62085 15.7486 9.62085 16.5831Z"
        fill="#909090"
      />
      <Path
        d="M13.9747 2.40625C11.6817 2.40597 9.44007 3.08568 7.53336 4.35941C5.62665 5.63314 4.14048 7.44369 3.26279 9.56208C2.38509 11.6805 2.15531 14.0116 2.60248 16.2606C3.04966 18.5095 4.15371 20.5754 5.77502 22.1969C7.39633 23.8184 9.46208 24.9227 11.711 25.3702C13.96 25.8176 16.2911 25.5881 18.4096 24.7107C20.5281 23.8333 22.3388 22.3473 23.6128 20.4407C24.8867 18.5342 25.5667 16.2927 25.5667 13.9997C25.5634 10.9262 24.341 7.97948 22.1679 5.80606C19.9947 3.63263 17.0482 2.40996 13.9747 2.40625ZM13.9747 23.3531C12.1247 23.3533 10.3162 22.805 8.77784 21.7774C7.23949 20.7498 6.04043 19.2891 5.33228 17.58C4.62412 15.8709 4.4387 13.9902 4.79944 12.1758C5.16019 10.3613 6.0509 8.69453 7.35894 7.38629C8.66698 6.07806 10.3336 5.18709 12.148 4.82608C13.9624 4.46506 15.8432 4.65021 17.5524 5.3581C19.2615 6.066 20.7224 7.26484 21.7503 8.80303C22.7781 10.3412 23.3267 12.1497 23.3267 13.9997C23.3241 16.4793 22.338 18.8566 20.5848 20.6101C18.8315 22.3636 16.4543 23.3501 13.9747 23.3531Z"
        fill={color}
      />
      <Path
        d="M13.9734 18.1769C13.1442 18.1782 12.336 17.917 11.6643 17.4309C11.265 17.142 10.9262 16.7824 10.6628 16.3727C10.3639 15.9076 9.80783 15.6109 9.28267 15.7836L9.05566 15.8583C8.53112 16.0308 8.23877 16.6012 8.49348 17.0912C8.93175 17.9342 9.56085 18.6689 10.336 19.2338C11.3818 19.996 12.6407 20.4105 13.9348 20.4187C15.2289 20.4269 16.4929 20.0284 17.5483 19.2795C18.3305 18.7245 18.9688 17.9979 19.4177 17.1606C19.6787 16.6738 19.3934 16.0997 18.871 15.9206L18.6434 15.8426C18.1209 15.6635 17.5617 15.9526 17.257 16.4132C16.9927 16.8128 16.6561 17.1631 16.2616 17.4447C15.5939 17.9214 14.7938 18.1774 13.9734 18.1769Z"
        fill={color}
      />
    </Svg>
  );
}

/**
 * 图层工具图标。
 */
export function DiyLayersIcon({ size = 24, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 20" fill="none" {...rest}>
      <Path
        d="M19.4073 10.0718L11.985 13.5024L4.55918 10.0718C4.28816 9.94861 3.94981 10.0328 3.80101 10.2612C3.65399 10.4911 3.75496 10.7781 4.02421 10.9043L11.7175 14.458C11.8008 14.4956 11.8929 14.5151 11.985 14.5151C12.0771 14.5151 12.1692 14.4956 12.2525 14.458L19.9422 10.9043C20.2133 10.7781 20.3125 10.4911 20.1654 10.2612C20.0166 10.0328 19.6783 9.94861 19.4073 10.0718Z"
        fill={color}
      />
      <Path
        d="M19.4073 13.4499L11.9857 17.1672L4.56058 13.4499C4.28958 13.3163 3.95126 13.4075 3.80248 13.6551C3.65546 13.9044 3.75642 14.2155 4.02566 14.3523L11.7183 18.2032C11.8015 18.244 11.8936 18.2651 11.9857 18.2651C12.0778 18.2651 12.1699 18.244 12.2532 18.2032L19.9423 14.3523C20.2133 14.2155 20.3124 13.9044 20.1654 13.6551C20.0166 13.4059 19.6783 13.3163 19.4073 13.4499ZM4.4667 7.90157L11.364 11.3583L11.4437 11.399C11.4561 11.4055 11.4685 11.4104 11.4827 11.4169L11.5783 11.4544C11.7076 11.5 11.844 11.5228 11.9822 11.5228C12.1646 11.5228 12.3435 11.4821 12.5313 11.3908L19.4977 7.90157C19.9476 7.67351 20.2292 7.19296 20.2327 6.64725C20.2327 6.10154 19.9511 5.621 19.4959 5.38805L12.5525 1.90855L12.5277 1.89552C12.5189 1.89226 12.5118 1.88737 12.5029 1.88412L12.3878 1.83525C12.0814 1.72448 11.7342 1.74565 11.4349 1.89389L4.47025 5.38805C4.02389 5.61122 3.7334 6.10643 3.7334 6.64725C3.7334 7.19133 4.01503 7.67188 4.4667 7.90157ZM5.00517 6.29051L11.9042 2.83381L12.1239 2.86313L18.9592 6.29051C19.0247 6.32309 19.1168 6.45666 19.1168 6.64562C19.1151 6.83784 19.023 6.97142 18.961 7.00237L12.0566 10.4477L11.8423 10.4281L5.00694 7.00237C4.9414 6.96979 4.85107 6.83621 4.85107 6.64725C4.85107 6.45503 4.93963 6.32309 5.00517 6.29051Z"
        fill={color}
      />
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
 * 删除图标。
 */
export function DiyDeleteIcon({ size = 18, color = '#FFFFFF', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none" {...rest}>
      <Path
        d="M5.5 6H12.5"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
      <Path
        d="M7 4.5H11"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
      <Path
        d="M6.5 6V12.5C6.5 13.05 6.95 13.5 7.5 13.5H10.5C11.05 13.5 11.5 13.05 11.5 12.5V6"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M8 8V11.5"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
      <Path
        d="M10 8V11.5"
        stroke={color}
        strokeWidth={1.5}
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
 * 圆形减号删除图标。
 */
export function DiyRemoveCircleIcon({ size = 18, color = '#222222', ...rest }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" fill="none" {...rest}>
      <Circle cx="9" cy="9" r="6.75" stroke={color} strokeWidth={1.4} />
      <Path d="M6.2 9H11.8" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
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
