import { Image, type ImageStyle } from 'react-native';

const BRAND_LOGO_SOURCE = require('@/assets/images/brand-logo-rounded.png');

type BrandLogoProps = {
  size: number;
  style?: ImageStyle;
};

/** Uses the cropped rounded source asset for every in-app brand logo. */
export function BrandLogo({ size, style }: BrandLogoProps) {
  return (
    <Image
      source={BRAND_LOGO_SOURCE}
      resizeMode="contain"
      style={[{ width: size, height: size }, style]}
    />
  );
}
