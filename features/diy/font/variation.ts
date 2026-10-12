import type { TextStyle } from 'react-native';

import type { DiyFontWeight } from '../document/types';

const REMOTE_VARIABLE_FONT_FAMILY_PREFIX = 'DiyRemoteFont-';

export function isRemoteDiyVariableFont(fontFamily?: string) {
  return Boolean(fontFamily?.startsWith(REMOTE_VARIABLE_FONT_FAMILY_PREFIX));
}

/**
 * Remote Source Han Sans weights are separate static files. Once a variant is
 * selected, its registered family must be rendered as normal to prevent React
 * Native/SVG from synthesizing a second weight on top of the selected file.
 */
export function getDiyRenderedFontWeight(
  fontFamily: string | undefined,
  fontWeight: DiyFontWeight
): NonNullable<TextStyle['fontWeight']> {
  if (isRemoteDiyVariableFont(fontFamily)) {
    return '400';
  }

  // 250 and 350 only identify downloaded Source Han files. They are never
  // passed to React Native's native font-weight parser.
  return fontWeight === '250' || fontWeight === '350' ? '400' : fontWeight;
}
