import { memo } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';

import type { DiyToolKey } from '@/features/diy-editor/types';
import { DIY_TOOL_LABELS } from '@/features/diy-editor/constants';
import { useDesignScale } from '@/hooks/use-design-scale';

import {
  DiyToolbarCutoutIcon,
  DiyToolbarImageIcon,
  DiyToolbarLayersIcon,
  DiyToolbarStickerIcon,
  DiyToolbarTextIcon,
} from './diy-editor-icons';

type DiyEditorToolbarProps = {
  /** 当前激活工具。 */
  activeTool: DiyToolKey | null;
  /** 点击工具时触发。 */
  onPressTool: (tool: DiyToolKey) => void;
};

/**
 * 编辑器底部工具栏。
 */
export const DiyEditorToolbar = memo(function DiyEditorToolbar({
  activeTool,
  onPressTool,
}: DiyEditorToolbarProps) {
  const { scaleSize } = useDesignScale();
  const { width: windowWidth } = useWindowDimensions();
  const tools: DiyToolKey[] = ['image', 'cutout', 'text', 'sticker', 'layers'];
  const toolbarWidth = Math.min(scaleSize(345), windowWidth - scaleSize(24));

  const renderIcon = (tool: DiyToolKey, color: string) => {
    switch (tool) {
      case 'image':
        return <DiyToolbarImageIcon size={scaleSize(20)} color={color} />;
      case 'cutout':
        return <DiyToolbarCutoutIcon size={scaleSize(20)} color={color} />;
      case 'text':
        return <DiyToolbarTextIcon size={scaleSize(20)} color={color} />;
      case 'sticker':
        return <DiyToolbarStickerIcon size={scaleSize(20)} color={color} />;
      case 'layers':
        return <DiyToolbarLayersIcon size={scaleSize(20)} color={color} />;
    }
  };

  return (
    <View
      style={{
        minHeight: scaleSize(72),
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
        {tools.map((tool) => {
          const active = activeTool === tool;
          const color = '#222222';

          return (
            <Pressable
              key={tool}
              onPress={() => onPressTool(tool)}
              style={{
                flex: 1,
                height: '100%',
                alignItems: 'center',
                justifyContent: 'center',
                paddingTop: scaleSize(2),
              }}>
              <View
                style={{
                  width: scaleSize(20),
                  height: scaleSize(20),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                {renderIcon(tool, color)}
              </View>
              <Text
                numberOfLines={1}
                style={{
                  marginTop: scaleSize(4),
                  color,
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(12),
                  fontWeight: active ? '500' : '400',
                  textAlign: 'center',
                  width: '100%',
                  includeFontPadding: false,
                }}>
                {DIY_TOOL_LABELS[tool]}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
});
