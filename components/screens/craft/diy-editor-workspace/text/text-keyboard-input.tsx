import { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import type { DiyTextElement } from '@/features/diy-editor/types';
import { DIY_DEFAULT_TEXT } from '@/features/diy-editor/constants';

type TextKeyboardInputProps = {
  element?: DiyTextElement;
  requestVersion: number;
  disabled: boolean;
  onChangeText: (text: string) => void;
};

/**
 * 文本内容只在键盘上方编辑，画布文字始终维持普通图层渲染与选中状态。
 */
export function TextKeyboardInput({
  element,
  requestVersion,
  disabled,
  onChangeText,
}: TextKeyboardInputProps) {
  const inputRef = useRef<TextInput>(null);
  const { height: windowHeight } = useWindowDimensions();
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSubscription = Keyboard.addListener(showEvent, (event) => {
      const nextHeight = Math.max(
        event.endCoordinates.height,
        windowHeight - event.endCoordinates.screenY,
      );
      setKeyboardHeight(nextHeight);
    });
    const hideSubscription = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, [windowHeight]);

  useEffect(() => {
    if (!element || requestVersion === 0 || disabled) {
      return;
    }

    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [disabled, element, requestVersion]);

  if (!element) {
    return null;
  }

  return (
    <View
      pointerEvents={keyboardHeight > 0 ? 'box-none' : 'none'}
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: keyboardHeight,
        zIndex: 20000,
        elevation: 20000,
        paddingHorizontal: 16,
        paddingVertical: 10,
        backgroundColor: '#FFFFFF',
        borderTopWidth: 1,
        borderTopColor: '#E8E8E8',
        opacity: keyboardHeight > 0 ? 1 : 0,
      }}>
      <TextInput
        ref={inputRef}
        accessibilityLabel='文字内容'
        editable={!disabled}
        multiline
        maxLength={100}
        value={element.text === DIY_DEFAULT_TEXT ? '' : element.text}
        onChangeText={onChangeText}
        placeholder={DIY_DEFAULT_TEXT}
        placeholderTextColor='#999999'
        style={{
          minHeight: 40,
          maxHeight: 96,
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderWidth: 1,
          borderColor: '#D9D9D9',
          color: '#1C1C1E',
          fontSize: 16,
          lineHeight: 22,
          textAlignVertical: 'center',
        }}
      />
    </View>
  );
}
