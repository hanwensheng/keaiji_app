import type { PropsWithChildren, ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { createButtonLabelStyle } from '@/components/ui/button-text';

import { MineBackIcon, MineChevronIcon } from './mine-icons';

export const MINE_AVATAR_SOURCE = require('@/assets/images/mine-avatar.png');
export const MINE_AVATAR_PLACEHOLDER_SOURCE = require('@/assets/images/mine-avatar.png');

type MinePageShellProps = PropsWithChildren<{
  title: string;
  titleFontSize?: number;
  right?: ReactNode;
  leftSlotWidth?: number;
  rightSlotWidth?: number;
  footer?: ReactNode;
  showBack?: boolean;
  onBack?: () => void;
  scrollable?: boolean;
  backgroundColor?: string;
  headerVariant?: 'default' | 'minimal' | 'none';
  bodyPaddingHorizontal?: number;
  bodyPaddingTop?: number;
  footerBottomMinimum?: number;
  footerPaddingTop?: number;
  footerBackgroundColor?: string;
  footerContainerStyle?: ViewStyle;
  contentContainerStyle?: ViewStyle;
}>;

/**
 * “我的”板块通用页面壳层。
 */
export function MinePageShell({
  title,
  titleFontSize = 15,
  right,
  leftSlotWidth,
  rightSlotWidth = 36,
  footer,
  showBack = true,
  onBack,
  scrollable = true,
  backgroundColor = '#F2F2F2',
  headerVariant = 'default',
  bodyPaddingHorizontal = 20,
  bodyPaddingTop = 16,
  footerBottomMinimum = 16,
  footerPaddingTop = 12,
  footerBackgroundColor,
  footerContainerStyle,
  contentContainerStyle,
  children,
}: MinePageShellProps) {
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
  const resolvedLeftSlotWidth = scaleSize(leftSlotWidth ?? 36);
  const resolvedRightSlotWidth = scaleSize(rightSlotWidth);
  const footerBottomPadding = useBottomSafeSpacing({ minimum: scaleSize(footerBottomMinimum) });

  const body = scrollable ? (
    <ScrollView
      bounces={false}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[
        {
          paddingHorizontal: scaleSize(bodyPaddingHorizontal),
          paddingTop: scaleSize(bodyPaddingTop),
          paddingBottom: scaleSize(20),
        },
        contentContainerStyle,
      ]}>
      {children}
    </ScrollView>
  ) : (
    <View
      style={[
        {
          flex: 1,
          paddingHorizontal: scaleSize(bodyPaddingHorizontal),
          paddingTop: scaleSize(bodyPaddingTop),
        },
        contentContainerStyle,
      ]}>
      {children}
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {headerVariant === 'none' ? (
        <View
          style={{
            height: insets.top,
            backgroundColor,
          }}
        />
      ) : (
        <View
          style={{
            paddingTop: insets.top,
            backgroundColor,
          }}>
          <View
            style={{
              height: headerVariant === 'minimal' ? scaleSize(36) : scaleSize(42),
              paddingHorizontal: scaleSize(12),
              flexDirection: 'row',
              alignItems: 'center',
            }}>
            <View style={{ width: resolvedLeftSlotWidth, alignItems: 'flex-start' }}>
              {showBack ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={onBack}
                  style={{
                    width: scaleSize(26),
                    height: scaleSize(26),
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <MineBackIcon size={scaleSize(20)} />
                </Pressable>
              ) : null}
            </View>

            {headerVariant === 'default' ? (
              <Text
                style={{
                  flex: 1,
                  color: '#222222',
                  fontSize: scaleSize(titleFontSize),
                  fontWeight: '500',
                  includeFontPadding: false,
                }}>
                {title}
              </Text>
            ) : (
              <View style={{ flex: 1 }} />
            )}

            <View style={{ width: resolvedRightSlotWidth, alignItems: 'flex-end' }}>{right}</View>
          </View>
        </View>
      )}

      <View style={{ flex: 1 }}>{body}</View>

      {footer ? (
        <View
          style={[
            {
              paddingHorizontal: scaleSize(bodyPaddingHorizontal),
              paddingTop: scaleSize(footerPaddingTop),
              paddingBottom: footerBottomPadding,
              backgroundColor: footerBackgroundColor ?? backgroundColor,
            },
            footerContainerStyle,
          ]}>
          {footer}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

/**
 * 通用白色卡片容器。
 */
export function MineCard({
  children,
  style,
}: PropsWithChildren<{
  style?: ViewStyle;
}>) {
  const { scaleSize } = useDesignScale();

  return (
    <View
      style={[
        {
          borderRadius: scaleSize(8),
          backgroundColor: '#FFFFFF',
          paddingHorizontal: scaleSize(16),
        },
        style,
      ]}>
      {children}
    </View>
  );
}

/**
 * 分组标题。
 */
export function MineSectionTitle({
  children,
  fontSize = 16,
  marginBottom = 12,
}: PropsWithChildren<{
  fontSize?: number;
  marginBottom?: number;
}>) {
  const { scaleSize } = useDesignScale();

  return (
    <Text
      style={{
        marginBottom: scaleSize(marginBottom),
        color: '#222222',
        fontSize: scaleSize(fontSize),
        fontWeight: '600',
      }}>
      {children}
    </Text>
  );
}

type MineListRowProps = {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  rightText?: string;
  rightSlot?: ReactNode;
  onPress?: () => void;
  showChevron?: boolean;
  isLast?: boolean;
  titleColor?: string;
  minHeight?: number;
  titleFontSize?: number;
  subtitleFontSize?: number;
  rightFontSize?: number;
  chevronSize?: number;
  contentPaddingVertical?: number;
  titleFontWeight?: TextStyle['fontWeight'];
};

/**
 * 通用列表行。
 */
export function MineListRow({
  title,
  subtitle,
  icon,
  rightText,
  rightSlot,
  onPress,
  showChevron = true,
  isLast = false,
  titleColor = '#222222',
  minHeight = 62,
  titleFontSize = 15,
  subtitleFontSize = 12,
  rightFontSize = 14,
  chevronSize = 18,
  contentPaddingVertical = 14,
  titleFontWeight = '500',
}: MineListRowProps) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={{
        minHeight: scaleSize(minHeight),
        flexDirection: 'row',
        alignItems: 'center',
        borderBottomWidth: isLast ? 0 : 1,
        borderBottomColor: '#F1F1F1',
        gap: scaleSize(12),
      }}>
      {icon ? <View style={{ width: scaleSize(22), alignItems: 'center' }}>{icon}</View> : null}

      <View style={{ flex: 1, paddingVertical: scaleSize(contentPaddingVertical) }}>
        <Text
          style={{
            color: titleColor,
            fontSize: scaleSize(titleFontSize),
            fontWeight: titleFontWeight,
          }}>
          {title}
        </Text>

        {subtitle ? (
          <Text
            style={{
              marginTop: scaleSize(4),
              color: '#9B9B9B',
              fontSize: scaleSize(subtitleFontSize),
              fontWeight: '400',
            }}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      {rightText ? (
        <Text
          style={{
            color: '#8A8A8A',
            fontSize: scaleSize(rightFontSize),
            fontWeight: '400',
          }}>
          {rightText}
        </Text>
      ) : null}

      {rightSlot}

      {showChevron ? <MineChevronIcon size={scaleSize(chevronSize)} /> : null}
    </Pressable>
  );
}

type MineActionButtonProps = {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  style?: ViewStyle;
  labelFontWeight?: TextStyle['fontWeight'];
  labelStyle?: TextStyle;
};

/**
 * 黑色主按钮。
 */
export function MinePrimaryButton({
  label,
  onPress,
  disabled = false,
  style,
  labelFontWeight = '600',
}: MineActionButtonProps) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        width: '100%',
        height: scaleSize(48),
        borderRadius: 999,
        backgroundColor: disabled ? '#BDBDBD' : '#222222',
        alignItems: 'center',
        justifyContent: 'center',
        ...(style ?? {}),
      }}>
      <Text
        style={createButtonLabelStyle({
          color: '#FFFFFF',
          fontSize: scaleSize(16),
          fontWeight: labelFontWeight,
        })}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * 白底描边按钮。
 */
export function MineSecondaryButton({ label, onPress, disabled = false, style, labelStyle }: MineActionButtonProps) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        width: '100%',
        height: scaleSize(48),
        borderRadius: 999,
        borderWidth: 1,
        borderColor: '#D8D8D8',
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.7 : 1,
        ...(style ?? {}),
      }}>
      <Text
        style={createButtonLabelStyle({
          color: '#999999',
          fontSize: scaleSize(16),
          fontWeight: '500',
          ...(labelStyle ?? {}),
        })}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * 设置页开关。
 */
export function MineSwitch({
  value,
  onValueChange,
  compact = false,
}: {
  value: boolean;
  onValueChange?: (nextValue: boolean) => void;
  compact?: boolean;
}) {
  const { scaleSize } = useDesignScale();
  const width = compact ? 48 : 50;
  const height = compact ? 28 : 30;
  const knobSize = compact ? 24 : 26;

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      onPress={() => onValueChange?.(!value)}
      style={{
        width: scaleSize(width),
        height: scaleSize(height),
        borderRadius: 999,
        padding: scaleSize(2),
        backgroundColor: value ? '#222222' : '#D9D9D9',
        justifyContent: 'center',
      }}>
      <View
        style={{
          width: scaleSize(knobSize),
          height: scaleSize(knobSize),
          borderRadius: 999,
          backgroundColor: '#FFFFFF',
          alignSelf: value ? 'flex-end' : 'flex-start',
        }}
      />
    </Pressable>
  );
}

/**
 * 圆形勾选框。
 */
export function MineCheckbox({
  checked,
  onPress,
}: {
  checked: boolean;
  onPress?: () => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={onPress}
      style={{
        width: scaleSize(20),
        height: scaleSize(20),
        borderRadius: 999,
        borderWidth: 1,
        borderColor: checked ? '#222222' : '#D8D8D8',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: checked ? '#222222' : '#FFFFFF',
      }}>
      {checked ? (
        <View
          style={{
            width: scaleSize(8),
            height: scaleSize(8),
            borderRadius: 999,
            backgroundColor: '#FFFFFF',
          }}
        />
      ) : null}
    </Pressable>
  );
}
