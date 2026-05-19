import { Text, View, type ViewStyle } from 'react-native';

import { useDesignScale } from '@/hooks/use-design-scale';

type EmptyDataProps = {
  title?: string;
  description?: string;
  minHeight?: number;
  style?: ViewStyle;
};

export function EmptyData({
  title = '暂无数据',
  description,
  minHeight,
  style,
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
      <View
        style={{
          width: scaleSize(92),
          height: scaleSize(68),
          borderRadius: scaleSize(18),
          backgroundColor: '#F5F5F5',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <View
          style={{
            width: scaleSize(46),
            height: scaleSize(8),
            borderRadius: 999,
            backgroundColor: '#D9D9D9',
          }}
        />
        <View
          style={{
            width: scaleSize(30),
            height: scaleSize(8),
            marginTop: scaleSize(8),
            borderRadius: 999,
            backgroundColor: '#E3E3E3',
          }}
        />
      </View>

      <Text
        style={{
          marginTop: scaleSize(18),
          color: '#222222',
          fontSize: scaleSize(16),
          lineHeight: scaleSize(22),
          fontWeight: '600',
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
    </View>
  );
}
