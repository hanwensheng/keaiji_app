import type { ReactNode } from 'react';
import { Text, View, type ViewStyle } from 'react-native';

import { useDesignScale } from '@/hooks/use-design-scale';
import { EmptyStateIllustration, NetworkErrorIllustration } from './app-illustrations';

type EmptyDataProps = {
  title?: string;
  description?: string;
  minHeight?: number;
  style?: ViewStyle;
  mode?: 'empty' | 'network';
  actionSlot?: ReactNode;
};

export function EmptyData({
  title = '暂无数据',
  description,
  minHeight,
  style,
  mode = 'empty',
  actionSlot,
}: EmptyDataProps) {
  const { scaleSize } = useDesignScale();

  return (
    <View
      style={[
        {
          minHeight: minHeight ?? scaleSize(320),
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: scaleSize(32),
        },
        style,
      ]}>
      {mode === 'network' ? (
        <NetworkErrorIllustration size={scaleSize(66)} />
      ) : (
        <EmptyStateIllustration size={scaleSize(100)} />
      )}

      <Text
        style={{
          marginTop: scaleSize(mode === 'network' ? 26 : 20),
          color: '#222222',
          fontSize: scaleSize(16),
          lineHeight: scaleSize(22),
          fontWeight: '500',
          textAlign: 'center',
        }}>
        {title}
      </Text>

      {description ? (
        <Text
          style={{
            marginTop: scaleSize(8),
            color: '#8A8A8A',
            fontSize: scaleSize(13),
            lineHeight: scaleSize(20),
            textAlign: 'center',
          }}>
          {description}
        </Text>
      ) : null}

      {actionSlot ? <View style={{ marginTop: scaleSize(28) }}>{actionSlot}</View> : null}
    </View>
  );
}
