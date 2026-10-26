/**
 * S5 文字模块：从旧工作区迁入，保留既有 UI、状态与事件顺序。
 * 草稿写回和素材操作由 features/diy 领域持有；本文件只协调 UI，不创建第二份草稿或历史栈。
 */
import { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  TextInput,
  Text,
} from 'react-native';
import { KeyboardController, KeyboardStickyView } from 'react-native-keyboard-controller';

import type { DiyTextElement } from '@/features/diy/document/types';
import { DIY_DEFAULT_TEXT } from '@/features/diy/document/constants';
import { countDiyTextCharacters, limitDiyTextLength } from '@/features/diy/document/text-layout';

type TextKeyboardInputProps = {
  element?: DiyTextElement;
  requestVersion: number;
  disabled: boolean;
  onChangeText: (text: string) => void;
  onKeyboardVisibilityChange: (visible: boolean) => void;
};

/**
 * 文本内容只在键盘上方编辑，画布文字始终维持普通图层渲染与选中状态。
 */
/** 受控 UI：开关、临时值与确认/取消均由对应操作 Hook 提供，布局沿用旧版。 */
export function TextKeyboardInput({
  element,
  requestVersion,
  disabled,
  onChangeText,
  onKeyboardVisibilityChange,
}: TextKeyboardInputProps) {
  const inputRef = useRef<TextInput>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const elementId = element?.id;

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSubscription = Keyboard.addListener(showEvent, (event) => {
      setKeyboardHeight(Math.max(event.endCoordinates.height, 0));
      onKeyboardVisibilityChange(true);
    });
    const hideSubscription = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
      onKeyboardVisibilityChange(false);
    });

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, [onKeyboardVisibilityChange]);

  // 输入内容会替换整个元素对象，只有显式编辑请求才允许重新聚焦。
  useEffect(() => {
    if (!elementId || requestVersion === 0 || disabled) {
      return;
    }

    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [disabled, elementId, requestVersion]);

  if (!element) {
    return null;
  }

  return (
    <>
      {/* 点击区位于输入条下方；只收键盘，避免同一次点击穿透后误选/删除画布图层。
          收起后移除该区域，恢复画布手势；Android 保留现有返回键与输入交互。 */}
      {Platform.OS === 'ios' && keyboardHeight > 0 ? (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel='收起文字键盘'
          onPress={() => {
            void KeyboardController.dismiss();
          }}
          style={{ position: 'absolute', inset: 0, zIndex: 19999 }}
        />
      ) : null}
      <KeyboardStickyView
        pointerEvents={keyboardHeight > 0 ? 'box-none' : 'none'}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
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
          onChangeText={(text) => onChangeText(limitDiyTextLength(text))}
          value={element.text === DIY_DEFAULT_TEXT ? '' : element.text}
          onBlur={() => {
            setKeyboardHeight(0);
            onKeyboardVisibilityChange(false);
          }}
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
        <Text style={{ marginTop: 4, alignSelf: 'flex-end', color: '#999999', fontSize: 12 }}>{countDiyTextCharacters(element.text)}/100</Text>
      </KeyboardStickyView>
    </>
  );
}
