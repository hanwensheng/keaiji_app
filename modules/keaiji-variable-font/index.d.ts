import type { ComponentType } from 'react';
import type { NativeSyntheticEvent, ViewProps } from 'react-native';

export type KeaijiStaticFontTextProps = ViewProps & {
  text: string;
  fontUri: string;
  fontSize: number;
  color: string;
  alignment: 'left' | 'center' | 'right';
  onContentWidthChange?: (event: NativeSyntheticEvent<{ width: number }>) => void;
};

export function isStaticFontTextAvailable(): boolean;
export const KeaijiStaticFontText: ComponentType<KeaijiStaticFontTextProps>;
