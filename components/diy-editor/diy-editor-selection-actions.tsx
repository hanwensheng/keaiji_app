import { memo, type ReactNode, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';

import {
  DIY_TEXT_COLOR_PRESETS,
  DIY_TEXT_FONT_PRESETS,
} from '@/features/diy-editor/constants';
import { getDiyRenderedFontWeight } from '@/features/diy-editor/font-variation';
import type { DiyElement, DiyTextFontPresetKey } from '@/features/diy-editor/types';
import { useDesignScale } from '@/hooks/use-design-scale';

import {
  DiyBringToFrontIcon,
  DiyDuplicateIcon,
  DiyFlipHorizontalIcon,
  DiyFlipVerticalIcon,
  DiySelectionBackIcon,
  DiySendToBackIcon,
  DiyTextColorIcon,
  DiyTextIcon,
} from './diy-editor-icons';

type DiyEditorSelectionActionsProps = {
  selectedElement?: DiyElement;
  selectedTextFontPresetKey?: DiyTextFontPresetKey;
  selectedTextColor?: string;
  selectedTextFontSize?: number;
  onBack: () => void;
  onDuplicate: () => void;
  onFlipHorizontal: () => void;
  onFlipVertical: () => void;
  onBringToFront: () => void;
  onSendToBack: () => void;
  onSelectTextFontPreset: (key: DiyTextFontPresetKey) => void;
  onSelectTextColor: (color: string) => void;
  onDecreaseTextFontSize: () => void;
  onIncreaseTextFontSize: () => void;
};

type SecondaryPanelKey = 'font' | 'color' | null;

type ActionItemProps = {
  label: string;
  active?: boolean;
  onPress: () => void;
  children: ReactNode;
};

function ActionItem({ label, active = false, onPress, children }: ActionItemProps) {
  const { scaleSize } = useDesignScale();
  const color = active ? '#017BF9' : '#222222';

  return (
    <Pressable
      onPress={onPress}
      style={{
        width: scaleSize(56),
        height: '100%',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'transparent',
        borderRadius: scaleSize(16),
      }}>
      <View
        style={{
          width: scaleSize(20),
          height: scaleSize(20),
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        {children}
      </View>
      <Text
        numberOfLines={1}
        style={{
          marginTop: scaleSize(2),
          color,
          fontSize: scaleSize(12),
          fontWeight: active ? '500' : '400',
          textAlign: 'center',
          width: '100%',
          includeFontPadding: false,
        }}>
        {label}
      </Text>
    </Pressable>
  );
}

export const DiyEditorSelectionActions = memo(function DiyEditorSelectionActions({
  selectedElement,
  selectedTextFontPresetKey,
  selectedTextColor,
  selectedTextFontSize,
  onBack,
  onDuplicate,
  onFlipHorizontal,
  onFlipVertical,
  onBringToFront,
  onSendToBack,
  onSelectTextFontPreset,
  onSelectTextColor,
  onDecreaseTextFontSize,
  onIncreaseTextFontSize,
}: DiyEditorSelectionActionsProps) {
  const { scaleSize } = useDesignScale();
  const { width: windowWidth } = useWindowDimensions();
  const [secondaryPanel, setSecondaryPanel] = useState<SecondaryPanelKey>(null);
  const isTextElement = selectedElement?.type === 'text';
  const toolbarWidth = Math.min(scaleSize(345), windowWidth - scaleSize(24));
  const fontPresets = useMemo(() => DIY_TEXT_FONT_PRESETS, []);

  useEffect(() => {
    setSecondaryPanel(null);
  }, [selectedElement?.id, selectedElement?.type]);

  const actions = useMemo(() => {
    if (!selectedElement) {
      return [];
    }

    if (isTextElement) {
      return [
        {
          key: 'font',
          label: '字体',
          active: secondaryPanel === 'font',
          icon: <DiyTextIcon size={scaleSize(20)} color={secondaryPanel === 'font' ? '#017BF9' : '#222222'} />,
          onPress: () => setSecondaryPanel((current) => (current === 'font' ? null : 'font')),
        },
        {
          key: 'color',
          label: '颜色',
          active: secondaryPanel === 'color',
          icon: <DiyTextColorIcon size={scaleSize(20)} color={secondaryPanel === 'color' ? '#017BF9' : '#222222'} />,
          onPress: () => setSecondaryPanel((current) => (current === 'color' ? null : 'color')),
        },
        {
          key: 'flip-x',
          label: '水平翻转',
          active: Boolean(selectedElement.transform.flipX),
          icon: <DiyFlipHorizontalIcon size={scaleSize(20)} color="#222222" />,
          onPress: onFlipHorizontal,
        },
        {
          key: 'flip-y',
          label: '垂直翻转',
          active: Boolean(selectedElement.transform.flipY),
          icon: <DiyFlipVerticalIcon size={scaleSize(20)} color="#222222" />,
          onPress: onFlipVertical,
        },
        {
          key: 'front',
          label: '置顶层',
          icon: <DiyBringToFrontIcon size={scaleSize(20)} color="#222222" />,
          onPress: onBringToFront,
        },
        {
          key: 'back',
          label: '置底层',
          icon: <DiySendToBackIcon size={scaleSize(20)} color="#222222" />,
          onPress: onSendToBack,
        },
      ];
    }

    return [
      {
        key: 'duplicate',
        label: '复制',
        icon: <DiyDuplicateIcon size={scaleSize(20)} color="#222222" />,
        onPress: onDuplicate,
      },
      {
        key: 'flip-x',
        label: '水平翻转',
        active: Boolean(selectedElement.transform.flipX),
        icon: <DiyFlipHorizontalIcon size={scaleSize(20)} color="#222222" />,
        onPress: onFlipHorizontal,
      },
      {
        key: 'flip-y',
        label: '垂直翻转',
        active: Boolean(selectedElement.transform.flipY),
        icon: <DiyFlipVerticalIcon size={scaleSize(20)} color="#222222" />,
        onPress: onFlipVertical,
      },
      {
        key: 'front',
        label: '置顶层',
        icon: <DiyBringToFrontIcon size={scaleSize(20)} color="#222222" />,
        onPress: onBringToFront,
      },
      {
        key: 'back',
        label: '置底层',
        icon: <DiySendToBackIcon size={scaleSize(20)} color="#222222" />,
        onPress: onSendToBack,
      },
    ];
  }, [
    isTextElement,
    onBringToFront,
    onDuplicate,
    onFlipHorizontal,
    onFlipVertical,
    onSendToBack,
    scaleSize,
    secondaryPanel,
    selectedElement,
    selectedElement?.transform.flipX,
    selectedElement?.transform.flipY,
  ]);

  if (!selectedElement) {
    return <View pointerEvents="none" style={{ minHeight: scaleSize(72) }} />;
  }

  return (
    <View
      style={{
        minHeight: scaleSize(72),
        // backgroundColor: '#F2F2F2',
        alignItems: 'center',
        justifyContent: 'center',
        paddingTop: scaleSize(6),
        paddingBottom: scaleSize(10),
      }}>
      <View
        style={{
          width: toolbarWidth,
          height: scaleSize(58),
          borderRadius: scaleSize(29),
          borderWidth: 0.5,
          borderColor: '#FFFFFF',
          backgroundColor: 'rgb(242, 242, 242)',
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: scaleSize(8),
          // shadowColor: '#000000',
          // shadowOffset: { width: 0, height: scaleSize(3) },
          // shadowOpacity: 0.04,
          // shadowRadius: scaleSize(10),
          // elevation: 2,
        }}>
        <Pressable
          onPress={onBack}
          style={{
            width: scaleSize(42),
            height: '100%',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <DiySelectionBackIcon size={scaleSize(20)} color="#15171E" />
        </Pressable>

        <View
          style={{
            width: 1,
            height: scaleSize(32),
            backgroundColor: '#E9E9E9',
            marginRight: scaleSize(8),
          }}
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{
            flex: 1,
          }}
          contentContainerStyle={{
            alignItems: 'center',
            gap: scaleSize(12)
            // paddingRight: scaleSize(8),
          }}>
          {actions.map((item) => (
            <ActionItem
              key={item.key}
              label={item.label}
              active={item.active}
              onPress={item.onPress}>
              {item.icon}
            </ActionItem>
          ))}
        </ScrollView>
      </View>

      {isTextElement && secondaryPanel === 'font' ? (
        <View
          style={{
            width: toolbarWidth,
            marginTop: scaleSize(8),
            minHeight: scaleSize(42),
            borderRadius: scaleSize(21),
            backgroundColor: '#FFFFFF',
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: scaleSize(8),
          }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: scaleSize(6),
              paddingRight: scaleSize(8),
            }}>
            <Pressable
              onPress={onDecreaseTextFontSize}
              style={{
                width: scaleSize(30),
                height: scaleSize(30),
                borderRadius: scaleSize(15),
                backgroundColor: '#F7F7F7',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(18),
                  fontWeight: '500',
                }}>
                -
              </Text>
            </Pressable>

            <Text
              style={{
                minWidth: scaleSize(26),
                color: '#222222',
                fontSize: scaleSize(13),
                fontWeight: '600',
                textAlign: 'center',
              }}>
              {selectedTextFontSize ?? 24}
            </Text>

            <Pressable
              onPress={onIncreaseTextFontSize}
              style={{
                width: scaleSize(30),
                height: scaleSize(30),
                borderRadius: scaleSize(15),
                backgroundColor: '#F7F7F7',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(18),
                  fontWeight: '500',
                }}>
                +
              </Text>
            </Pressable>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flex: 1 }}
            contentContainerStyle={{
              gap: scaleSize(8),
              alignItems: 'center',
              paddingRight: scaleSize(4),
            }}>
            {fontPresets.map((preset) => {
              const active = preset.key === selectedTextFontPresetKey;

              return (
                <Pressable
                  key={preset.key}
                  onPress={() => onSelectTextFontPreset(preset.key)}
                  style={{
                    minWidth: scaleSize(76),
                    height: scaleSize(32),
                    borderRadius: scaleSize(16),
                    paddingHorizontal: scaleSize(12),
                    backgroundColor: active ? '#017BF9' : '#F7F7F7',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <Text
                    style={{
                      color: active ? '#FFFFFF' : '#222222',
                      fontSize: scaleSize(12),
                      fontWeight: getDiyRenderedFontWeight(preset.fontFamily, preset.fontWeight),
                      fontFamily: preset.fontFamily,
                      includeFontPadding: false,
                    }}>
                    {preset.previewText}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {isTextElement && secondaryPanel === 'color' ? (
        <View
          style={{
            width: toolbarWidth,
            marginTop: scaleSize(8),
            minHeight: scaleSize(42),
            borderRadius: scaleSize(21),
            backgroundColor: '#FFFFFF',
            justifyContent: 'center',
          }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: scaleSize(12),
              gap: scaleSize(9),
              alignItems: 'center',
            }}>
            {DIY_TEXT_COLOR_PRESETS.map((color) => {
              const active = color === selectedTextColor;

              return (
                <Pressable
                  key={color}
                  onPress={() => onSelectTextColor(color)}
                  style={{
                    width: scaleSize(28),
                    height: scaleSize(28),
                    borderRadius: scaleSize(14),
                    backgroundColor: color,
                    borderWidth: active ? 3 : 1,
                    borderColor: active ? '#017BF9' : color === '#FFFFFF' ? '#E6E6E6' : 'transparent',
                  }}
                />
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
});
