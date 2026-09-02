import React from 'react';
import { Platform, requireNativeComponent, UIManager } from 'react-native';

const VIEW_NAME = 'KeaijiStaticFontText';
const NativeStaticFontText =
  Platform.OS === 'ios' && UIManager.getViewManagerConfig(VIEW_NAME)
    ? requireNativeComponent(VIEW_NAME)
    : null;

export function isStaticFontTextAvailable() {
  return Boolean(NativeStaticFontText);
}

export function KeaijiStaticFontText(props) {
  return NativeStaticFontText ? <NativeStaticFontText {...props} /> : null;
}
