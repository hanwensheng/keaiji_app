import { Image, Pressable, ScrollView, Text, View } from 'react-native';

import { useDesignScale } from '@/hooks/use-design-scale';

type BrandTabItem = {
  key: string;
  label: string;
  logoUri?: string;
};

type BrandSwitchTabsProps = {
  items: BrandTabItem[];
  selectedKey: string;
  onChange: (key: string) => void;
};

/**
 * 左侧品牌切换标签栏。
 */
export function BrandSwitchTabs({
  items,
  selectedKey,
  onChange,
}: BrandSwitchTabsProps) {
  const { scaleSize } = useDesignScale();
  const selectedIndex = items.findIndex((item) => item.key === selectedKey);
  const cornerRadius = scaleSize(20);
  const hasSelection = selectedIndex >= 0;

  return (
    <View
      style={{
        width: scaleSize(84),
        backgroundColor: '#F7F7F7',
      }}>
      <ScrollView
        style={{ backgroundColor: '#F7F7F7' }}
        bounces={false}
        showsVerticalScrollIndicator={false}>
        {items.map((item, index) => {
          const isSelected = item.key === selectedKey;
          const isBeforeSelected = hasSelection && index === selectedIndex - 1;
          const isAfterSelected = hasSelection && index === selectedIndex + 1;

          return (
            <Pressable
              key={item.key}
              onPress={() => onChange(item.key)}
              style={{
                height: scaleSize(54),
                backgroundColor: '#F7F7F7',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              }}>
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: 0,
                  bottom: 0,
                  backgroundColor: '#FFFFFF',
                }}
              />

              {!isSelected ? (
                <View
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    top: 0,
                    bottom: 0,
                    backgroundColor: '#F7F7F7',
                    borderTopRightRadius: isAfterSelected ? cornerRadius : 0,
                    borderBottomRightRadius: isBeforeSelected ? cornerRadius : 0,
                  }}
                />
              ) : null}

              (
                <Text
                  style={{
                    color: isSelected ? '#222222' : '#999999',
                    fontSize: scaleSize(isSelected ? 14 : 12),
                    lineHeight: scaleSize(18),
                    fontWeight: isSelected ? '500' : '400',
                    textAlign: 'center',
                    includeFontPadding: false,
                  }}>
                  {item.label}
                </Text>
              )
            </Pressable>
          );
        })}

        <View
          style={{
            minHeight: scaleSize(160),
            backgroundColor: '#F7F7F7',
          }}
        />
      </ScrollView>
    </View>
  );
}
