import { memo } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';

import type { DiyToolKey } from '@/features/diy-editor/types';
import { DIY_TOOL_LABELS } from '@/features/diy-editor/constants';
import { useDesignScale } from '@/hooks/use-design-scale';

import {
  DiyCutoutIcon,
  DiyImageIcon,
  DiyLayersIcon,
  DiyStickerIcon,
  DiyTextIcon,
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
        return <DiyImageIcon size={scaleSize(18)} color={color} />;
      case 'cutout':
        return <DiyCutoutIcon size={scaleSize(18)} color={color} />;
      case 'text':
        return <DiyTextIcon size={scaleSize(18)} color={color} />;
      case 'sticker':
        return <DiyStickerIcon size={scaleSize(18)} color={color} />;
      case 'layers':
        return <DiyLayersIcon size={scaleSize(18)} color={color} />;
    }
  };

  return (
    <View
      style={{
        minHeight: scaleSize(72),
        backgroundColor: '#F2F2F2',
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
          borderColor: '#ECECEC',
          backgroundColor: '#FFFFFF',
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: scaleSize(8),
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: scaleSize(3) },
          shadowOpacity: 0.04,
          shadowRadius: scaleSize(10),
          elevation: 2,
        }}>
        {tools.map((tool) => {
          const active = activeTool === tool || (activeTool === null && tool === 'image');
          const color = active ? '#222222' : '#5D5D5D';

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
                  marginTop: scaleSize(5),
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
