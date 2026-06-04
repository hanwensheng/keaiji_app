import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';

type SelectionShellTabItem = {
  draftId: string;
  label: string;
  fullLabel?: string;
  brandName?: string;
  brandLogoUri?: string;
  type?: 'draft' | 'my-designs';
};

type SelectionPageShellProps = {
  model: string;
  children: ReactNode;
  /** 点击“选择其他手机型号”时触发。 */
  onAddOtherModel?: () => void | Promise<void>;
  /** 点击“选择当前手机型号”时触发。 */
  onAddCurrentModel?: () => void | Promise<void>;
  onChangeModel?: () => void | Promise<void>;
  /** 点击删除设计时触发。 */
  onDeleteDesign?: () => void | Promise<void>;
  /** 顶部多草稿 tab。 */
  tabs?: SelectionShellTabItem[];
  /** 当前激活草稿 ID。 */
  activeDraftId?: string | null;
  /** 点击顶部 tab 时触发。 */
  onSelectTab?: (draftId: string) => void;
  /** 是否显示右上角三点更多操作。 */
  showMoreActions?: boolean;
  /** 没有本地工作区但存在远端设计时，显示“我的设计”入口。 */
  showMyDesignsShortcut?: boolean;
  /** 首页空态时隐藏当前壳层，让开始创作面板独占。 */
  hidden?: boolean;
};

const SELECT_SHELL_TOP_GAP = 8;
const SELECT_SHELL_TAB_HEIGHT = 48;
const SELECT_SHELL_TAB_CURVE_OFFSET = 30;
const SELECT_SHELL_MORE_ROW_TOP_PADDING = 10;
const SELECT_SHELL_MORE_ROW_HORIZONTAL_PADDING = 20;
const SELECT_SHELL_MORE_MENU_TOP = 34;
const SELECTION_SHEET_HEIGHT = 264;
const SELECTION_SHEET_HORIZONTAL_PADDING = 20;
const SELECTION_SHEET_TOP_PADDING = 40;
const SELECTION_SHEET_BOTTOM_PADDING = 20;
const SELECTION_SHEET_CONFIRM_ACTION_TOP_MARGIN = 48;
const SELECTION_SHEET_ACTION_GAP = 15;

type PendingConfirmAction = 'change-model' | 'delete-design';

type SelectionSheetAction = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'outline' | 'solid';
};

/**
 * 顶部机型胶囊中使用的苹果 Logo。
 */
export function AppleLogo({ size, color = '#222222' }: { size: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="20 76 16 16" fill="none">
      <Path
        d="M33.072 86.56C33.5093 87.1787 34.0107 87.5787 34.576 87.76C34.3307 88.5173 33.9413 89.3067 33.408 90.128C32.5867 91.3653 31.776 91.984 30.976 91.984C30.6773 91.984 30.2347 91.8827 29.648 91.68C29.104 91.4773 28.6293 91.376 28.224 91.376C27.8187 91.376 27.3707 91.4827 26.88 91.696C26.368 91.8987 25.9467 92 25.616 92C24.656 92 23.712 91.184 22.784 89.552C21.856 87.9413 21.392 86.3573 21.392 84.8C21.392 83.36 21.744 82.1813 22.448 81.264C23.1733 80.3467 24.0693 79.888 25.136 79.888C25.3707 79.888 25.632 79.9173 25.92 79.976C26.208 80.0347 26.5067 80.144 26.816 80.304C27.1467 80.4853 27.4187 80.6107 27.632 80.68C27.8453 80.7493 28.0107 80.784 28.128 80.784C28.2667 80.784 28.48 80.752 28.768 80.688C29.056 80.624 29.344 80.5067 29.632 80.336C29.9413 80.1653 30.208 80.0373 30.432 79.952C30.656 79.8667 30.8853 79.824 31.12 79.824C31.8667 79.824 32.5387 80.0267 33.136 80.432C33.456 80.6453 33.7813 80.96 34.112 81.376C33.6213 81.8027 33.264 82.176 33.04 82.496C32.624 83.0933 32.416 83.744 32.416 84.448C32.416 85.2267 32.6347 85.9307 33.072 86.56Z"
        fill={color}
      />
      <Path
        d="M29.856 79.088C29.4827 79.44 29.1413 79.6693 28.832 79.776C28.7253 79.808 28.5893 79.8373 28.424 79.864C28.2587 79.8907 28.0693 79.9147 27.856 79.936C27.8667 78.9973 28.112 78.1867 28.592 77.504C29.072 76.8213 29.8613 76.352 30.96 76.096C30.9813 76.2027 30.9973 76.2773 31.008 76.32V76.496C31.008 76.88 30.9173 77.312 30.736 77.792C30.544 78.2613 30.2507 78.6933 29.856 79.088Z"
        fill={color}
      />
    </Svg>
  );
}

/**
 * “我的设计”固定 tab 使用的五角星图标。
 * 使用 Figma 导出的路径做近似还原，选中时深色，未选中时浅灰。
 */
function FavoriteStarIcon({ size, color = '#222222' }: { size: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="20 76 16 16" fill="none">
      <Path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M27.2826 77.4288C27.6788 76.5889 28.3233 76.592 28.7172 77.4288L30.1078 80.382C30.3067 80.8022 30.83 81.1984 31.2699 81.2658L34.3822 81.7384C35.2679 81.8731 35.4626 82.5146 34.8256 83.1661L32.5736 85.465C32.2531 85.7923 32.0544 86.435 32.1293 86.8947L32.6615 90.1398C32.8127 91.0636 32.2899 91.4565 31.5013 91.0226L28.7172 89.4904C28.321 89.2719 27.6755 89.2734 27.2816 89.4904L24.4984 91.0226C23.7069 91.4588 23.1871 91.0606 23.3383 90.1398L23.8705 86.8947C23.9461 86.432 23.7452 85.791 23.4262 85.466L21.1752 83.1661C20.5342 82.5123 20.7364 81.8722 21.6176 81.7374L24.7299 81.2648C25.1728 81.1967 25.6936 80.799 25.891 80.381L27.2826 77.4288ZM27.1996 81.2003C26.9122 81.2004 26.5982 81.3038 26.309 81.4484C26.0122 81.5967 25.7068 81.8046 25.432 82.0519C24.8986 82.532 24.3998 83.2328 24.3998 84.0001C24.3999 84.2209 24.5793 84.3995 24.8002 84.3995C25.0209 84.3995 25.1995 84.2209 25.1996 84.0001C25.1996 83.5675 25.5016 83.0675 25.9681 82.6476C26.1932 82.4451 26.4383 82.2783 26.6664 82.1642C26.9016 82.0466 27.0872 82.0002 27.1996 82.0001C27.4205 82.0001 27.6 81.8207 27.6 81.5997C27.5999 81.3789 27.4205 81.2003 27.1996 81.2003Z"
        fill={color}
      />
    </Svg>
  );
}

/**
 * 简化版华为图标，用于顶部多手机壳 tab。
 */
function HuaweiLogo({ size, color = '#9F9F9F' }: { size: number; color?: string }) {
  const petal = { width: size * 0.22, height: size * 0.38 };

  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      {[
        { top: size * 0.04, left: size * 0.39, rotate: '0deg' },
        { top: size * 0.16, left: size * 0.18, rotate: '-38deg' },
        { top: size * 0.16, left: size * 0.6, rotate: '38deg' },
        { top: size * 0.38, left: size * 0.1, rotate: '-60deg' },
        { top: size * 0.38, left: size * 0.69, rotate: '60deg' },
      ].map((item, index) => (
        <View
          key={index}
          style={{
            position: 'absolute',
            top: item.top,
            left: item.left,
            width: petal.width,
            height: petal.height,
            borderRadius: size,
            backgroundColor: color,
            transform: [{ rotate: item.rotate }],
          }}
        />
      ))}
    </View>
  );
}

/**
 * 根据品牌渲染顶部 tab 内的小图标。
 */
function BrandTabIcon({
  type = 'draft',
  brandName,
  brandLogoUri,
  active,
  scaleSize,
}: {
  type?: 'draft' | 'my-designs';
  brandName?: string;
  brandLogoUri?: string;
  active: boolean;
  scaleSize: (value: number) => number;
}) {
  const normalizedBrand = brandName?.trim().toLowerCase();
  const iconColor = active ? '#222222' : '#A8A8A8';

  if (type === 'my-designs') {
    return <FavoriteStarIcon size={scaleSize(14)} color={iconColor} />;
  }

  if (brandLogoUri) {
    return (
      <Image
        source={{ uri: brandLogoUri }}
        resizeMode="contain"
        style={{
          width: scaleSize(14),
          height: scaleSize(14),
          opacity: active ? 1 : 0.56,
        }}
      />
    );
  }

  if (normalizedBrand?.includes('华为') || normalizedBrand?.includes('huawei')) {
    return <HuaweiLogo size={scaleSize(12)} color={iconColor} />;
  }

  return <AppleLogo size={scaleSize(12)} color={iconColor} />;
}

/**
 * 顶部帽檐式多手机壳 tab。
 */
function MultiDraftTabs({
  items,
  activeDraftId,
  onSelectTab,
  scaleSize,
  top,
}: {
  items: SelectionShellTabItem[];
  activeDraftId?: string | null;
  onSelectTab?: (draftId: string) => void;
  scaleSize: (value: number) => number;
  top: number;
}) {
  return (
    <View
      style={{
        position: 'absolute',
        left: 0,
        right: scaleSize(50),
        top,
        height: scaleSize(48),
        zIndex: 18,
        justifyContent: 'flex-end',
      }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{
          alignItems: 'flex-end',
          paddingLeft: scaleSize(0),
          paddingRight: scaleSize(8),
        }}>
        {items.map((item, index) => {
          const active = item.draftId === activeDraftId;
          const activeLabel = item.fullLabel ?? item.label;
          const inactiveWidth = item.type === 'my-designs' ? scaleSize(96) : scaleSize(98);
          const inactiveTextWidth = item.type === 'my-designs' ? scaleSize(58) : scaleSize(58);

          return (
            <Pressable
              key={item.draftId}
              onPress={() => onSelectTab?.(item.draftId)}
              style={{
                position: 'relative',
                height: active ? scaleSize(48) : scaleSize(42),
                minWidth: active ? scaleSize(116) : inactiveWidth,
                maxWidth: active ? scaleSize(210) : inactiveWidth,
                marginTop: active ? 0 : scaleSize(6),
                marginRight: scaleSize(2),
                paddingLeft: active ? scaleSize(14) : scaleSize(16),
                paddingRight: active ? scaleSize(16) : scaleSize(12),
                borderTopLeftRadius: scaleSize(20),
                borderTopRightRadius: scaleSize(20),
                backgroundColor: active ? '#FFFFFF' : 'transparent',
                flexDirection: 'row',
                alignItems: 'center',
                overflow: 'visible',
              }}>
              {active ? (
                <Svg
                  width="100%"
                  height={scaleSize(48)}
                  viewBox="0 0 110 48"
                  preserveAspectRatio="none"
                  style={{
                    position: 'absolute',
                    left: 0,
                    bottom: 0,
                  }}>
                  <Path
                    d="M0 20C0 8.95431 8.95431 0 20 0H90C101.046 0 110 8.95431 110 20V48H0V20Z"
                    fill="#FFFFFF"
                  />
                </Svg>
              ) : null}

              {active && index > 0 ? (
                <Svg
                  width={scaleSize(18)}
                  height={scaleSize(24)}
                  viewBox="0 0 18 24"
                  style={{
                    position: 'absolute',
                    left: -scaleSize(17),
                    bottom: 0,
                  }}>
                  <Path
                    d="M18 0C18 0 16.941 24 0 24C4.5 24 18 24 18 24V0Z"
                    fill="#FFFFFF"
                  />
                </Svg>
              ) : null}

              {active ? (
                <Svg
                  width={scaleSize(18)}
                  height={scaleSize(24)}
                  viewBox="0 0 18 24"
                  style={{
                    position: 'absolute',
                    right: -scaleSize(17),
                    bottom: 0,
                  }}>
                  <Path
                    d="M0 0C0 0 1.059 24 18 24C13.5 24 0 24 0 24V0Z"
                    fill="#FFFFFF"
                  />
                </Svg>
              ) : null}

              <BrandTabIcon
                type={item.type}
                brandName={item.brandName}
                brandLogoUri={item.brandLogoUri}
                active={active}
                scaleSize={scaleSize}
              />

              <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={{
                  flexShrink: active ? 1 : 0,
                  width: active ? undefined : inactiveTextWidth,
                  maxWidth: active ? scaleSize(150) : inactiveTextWidth,
                  marginLeft: scaleSize(6),
                  color: active ? '#222222' : '#A5A5A5',
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(16),
                  fontWeight: active ? '500' : '400',
                  includeFontPadding: false,
                }}>
                {active ? activeLabel : item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/**
 * 右上角切换机型的圆形加号按钮图标。
 */
function PlusSwitcherIcon({ size }: { size: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 999,
        borderWidth: 0.5,
        borderColor: 'rgba(221, 221, 221, 0.68)',
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <View
        style={{
          position: 'absolute',
          width: size * 0.43,
          height: size * 0.07,
          borderRadius: 999,
          backgroundColor: '#222222',
        }}
      />
      <View
        style={{
          position: 'absolute',
          width: size * 0.43,
          height: size * 0.07,
          borderRadius: 999,
          backgroundColor: '#222222',
          transform: [{ rotate: '90deg' }],
        }}
      />
    </View>
  );
}

/**
 * 右上角更多菜单按钮图标。
 */
function MoreIcon({ size, active = false }: { size: number; active?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.18 }}>
      {[0, 1, 2].map((dot) => (
        <View
          key={dot}
          style={{
            width: size * 0.25,
            height: size * 0.25,
            borderRadius: 999,
            backgroundColor: active ? '#017BF9' : '#222222',
          }}
        />
      ))}
    </View>
  );
}

/**
 * 切换型号菜单项图标。
 */
function SwitchModelIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path
        d="M3 5.5H11.5"
        stroke="#222222"
        strokeWidth={1.6}
        strokeLinecap="round"
      />
      <Path
        d="M9.5 3.5L11.5 5.5L9.5 7.5"
        stroke="#222222"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M13 10.5H4.5"
        stroke="#222222"
        strokeWidth={1.6}
        strokeLinecap="round"
      />
      <Path
        d="M6.5 8.5L4.5 10.5L6.5 12.5"
        stroke="#222222"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * 删除设计菜单项图标。
 */
function DeleteDesignIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path
        d="M5.5 4.5H10.5"
        stroke="#222222"
        strokeWidth={1.5}
        strokeLinecap="round"
      />
      <Path
        d="M4.5 5.5L5.1 12.2C5.14 12.64 5.5 13 5.94 13H10.06C10.5 13 10.86 12.64 10.9 12.2L11.5 5.5"
        stroke="#222222"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M6.2 3.5L6.45 2.95C6.58 2.66 6.87 2.48 7.19 2.48H8.81C9.13 2.48 9.42 2.66 9.55 2.95L9.8 3.5"
        stroke="#222222"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M3.5 4.5H12.5"
        stroke="#222222"
        strokeWidth={1.5}
        strokeLinecap="round"
      />
      <Path d="M6.75 7.2V10.7" stroke="#222222" strokeWidth={1.3} strokeLinecap="round" />
      <Path d="M9.25 7.2V10.7" stroke="#222222" strokeWidth={1.3} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * 顶部三点菜单浮层。
 */
function MoreMenu({
  scaleSize,
  onChangeModel,
  onDeleteDesign,
}: {
  scaleSize: (value: number) => number;
  onChangeModel?: () => void;
  onDeleteDesign?: () => void;
}) {
  return (
    <View
      style={{
        position: 'absolute',
        right: 0,
        top: scaleSize(SELECT_SHELL_MORE_MENU_TOP),
        width: scaleSize(128),
        height: scaleSize(106),
        paddingVertical: scaleSize(8),
        borderRadius: scaleSize(10),
        backgroundColor: '#FFFFFF',
        shadowColor: '#000000',
        shadowOpacity: 0.14,
        shadowRadius: scaleSize(18),
        shadowOffset: { width: 0, height: scaleSize(6) },
        elevation: 16,
        zIndex: 30,
      }}>
      <Pressable
        onPress={onChangeModel}
        style={{
          height: scaleSize(48),
          paddingHorizontal: scaleSize(24),
          flexDirection: 'row',
          alignItems: 'center',
        }}>
        <SwitchModelIcon size={scaleSize(16)} />
        <Text
          style={{
            marginLeft: scaleSize(8),
            color: '#222222',
            fontSize: scaleSize(14),
            lineHeight: scaleSize(16),
            fontWeight: '400',
          }}>
          切换型号
        </Text>
      </Pressable>

      <Pressable
        onPress={onDeleteDesign}
        style={{
          height: scaleSize(48),
          paddingHorizontal: scaleSize(24),
          flexDirection: 'row',
          alignItems: 'center',
        }}>
        <DeleteDesignIcon size={scaleSize(16)} />
        <Text
          style={{
            marginLeft: scaleSize(8),
            color: '#222222',
            fontSize: scaleSize(14),
            lineHeight: scaleSize(16),
            fontWeight: '400',
          }}>
          删除设计
        </Text>
      </Pressable>
    </View>
  );
}

function SelectionSheetActionButton({
  action,
  scaleSize,
}: {
  action: SelectionSheetAction;
  scaleSize: (value: number) => number;
}) {
  const solid = action.variant === 'solid';

  return (
    <Pressable
      accessibilityRole="button"
      disabled={action.disabled}
      onPress={action.onPress}
      style={{
        flex: 1,
        height: scaleSize(50),
        borderRadius: 999,
        borderWidth: solid ? 0 : scaleSize(1),
        borderColor: solid ? 'transparent' : '#222222',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: solid ? '#222222' : '#FFFFFF',
        opacity: action.disabled ? 0.35 : 1,
      }}>
      <Text
        style={{
          color: solid ? '#FFFFFF' : '#222222',
          fontSize: scaleSize(14),
          lineHeight: scaleSize(14),
          fontWeight: '500',
          includeFontPadding: false,
        }}>
        {action.label}
      </Text>
    </Pressable>
  );
}

function SelectionActionSheet({
  visible,
  title,
  description,
  onClose,
  leftAction,
  rightAction,
}: {
  visible: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  leftAction: SelectionSheetAction;
  rightAction: SelectionSheetAction;
}) {
  const { scaleSize } = useDesignScale();
  const bottomPadding = useBottomSafeSpacing({
    minimum: scaleSize(SELECTION_SHEET_BOTTOM_PADDING),
    iosExtra: scaleSize(SELECTION_SHEET_BOTTOM_PADDING),
  });
  const sheetHeight = scaleSize(SELECTION_SHEET_HEIGHT);

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      closeOnOverlayPress
      sheetStyle={{
        height: sheetHeight,
        minHeight: sheetHeight,
        borderTopLeftRadius: scaleSize(24),
        borderTopRightRadius: scaleSize(24),
        paddingBottom: 0,
      }}>
      <View
        style={{
          height: sheetHeight,
          minHeight: sheetHeight,
          paddingTop: scaleSize(SELECTION_SHEET_TOP_PADDING),
          paddingHorizontal: scaleSize(SELECTION_SHEET_HORIZONTAL_PADDING),
          paddingBottom: bottomPadding,
        }}>
        <Text
          style={{
            marginHorizontal: scaleSize(20),
            color: '#222222',
            fontSize: scaleSize(20),
            lineHeight: scaleSize(20),
            fontStyle: 'normal',
            fontWeight: '500',
            textAlign: 'center',
            includeFontPadding: false,
          }}>
          {title}
        </Text>

        <View
          style={{
            flex: 1,
            width: '100%',
            alignItems: 'stretch',
            justifyContent: 'flex-end',
          }}>
          {description ? (
            <Text
              style={{
                marginHorizontal: scaleSize(20),
                color: '#222222',
                fontSize: scaleSize(16),
                lineHeight: scaleSize(24),
                fontStyle: 'normal',
                fontWeight: '400',
                textAlign: 'center',
                includeFontPadding: false,
              }}>
              {description}
            </Text>
          ) : null}

          <View
            style={{
              marginTop: description ? scaleSize(SELECTION_SHEET_CONFIRM_ACTION_TOP_MARGIN) : 0,
              flexDirection: 'row',
              gap: scaleSize(SELECTION_SHEET_ACTION_GAP),
            }}>
            <SelectionSheetActionButton action={leftAction} scaleSize={scaleSize} />
            <SelectionSheetActionButton action={rightAction} scaleSize={scaleSize} />
          </View>
        </View>
      </View>
    </BottomSheetModal>
  );
}

/**
 * 选择类页面的统一外层骨架。
 * 负责渲染顶部机型信息、右上角切换入口和页面主体容器。
 */
export function SelectionPageShell({
  model,
  children,
  onAddOtherModel,
  onAddCurrentModel,
  onChangeModel,
  onDeleteDesign,
  tabs,
  activeDraftId,
  onSelectTab,
  showMoreActions = true,
  showMyDesignsShortcut = false,
  hidden = false,
}: SelectionPageShellProps) {
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
  const hasDraftTabs = Boolean(tabs && tabs.length > 0);
  const showSingleMyDesignsTab = !hasDraftTabs && showMyDesignsShortcut;
  const shellTopBase = insets.top + scaleSize(SELECT_SHELL_TOP_GAP);
  const topPanelHeight = shellTopBase + scaleSize(SELECT_SHELL_TAB_HEIGHT);
  const modelCapsuleTop = shellTopBase;
  const modelCurveTop = shellTopBase + scaleSize(SELECT_SHELL_TAB_CURVE_OFFSET);
  const multiTabsTop = shellTopBase;
  const switcherTop = shellTopBase;
  const bottomCurveTop = topPanelHeight;
  const showAddDesignEntry = Boolean(onAddOtherModel || onAddCurrentModel);
  const [menuVisible, setMenuVisible] = useState(false);
  const [addDesignSheetVisible, setAddDesignSheetVisible] = useState(false);
  const [pendingConfirmAction, setPendingConfirmAction] = useState<PendingConfirmAction | null>(
    null
  );
  const activeTab = useMemo(() => {
    return tabs?.find((item) => item.draftId === activeDraftId);
  }, [activeDraftId, tabs]);
  const confirmDialogConfig = useMemo(() => {
    if (pendingConfirmAction === 'change-model') {
      return {
        title: '切换手机型号',
        message: '注意！切换后，您之前的设计将会丢失！',
        confirmLabel: '确定切换',
      };
    }

    if (pendingConfirmAction === 'delete-design') {
      return {
        title: '确认删除该工作区?',
        message: '注意！删除后，您将无法恢复！',
        confirmLabel: '狠心删除',
      };
    }

    return null;
  }, [pendingConfirmAction]);

  /**
   * 当前页面不展示三点操作区时，顺手关闭菜单浮层，避免切页后残留命中层。
   */
  useEffect(() => {
    if (!showMoreActions && menuVisible) {
      setMenuVisible(false);
    }
  }, [menuVisible, showMoreActions]);

  useEffect(() => {
    setMenuVisible(false);
  }, [activeDraftId]);

  useEffect(() => {
    if (!showAddDesignEntry && addDesignSheetVisible) {
      setAddDesignSheetVisible(false);
    }
  }, [addDesignSheetVisible, showAddDesignEntry]);

  const handleSelectAddDesignOption = (action?: () => void | Promise<void>) => {
    setAddDesignSheetVisible(false);

    if (!action) {
      return;
    }

    requestAnimationFrame(() => {
      void action();
    });
  };

  if (hidden) {
    return null;
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          height: topPanelHeight,
          backgroundColor: '#EDEDED',
        }}
      />

      {hasDraftTabs && tabs ? (
        <MultiDraftTabs
          items={tabs}
          activeDraftId={activeDraftId}
          onSelectTab={onSelectTab}
          scaleSize={scaleSize}
          top={multiTabsTop}
        />
      ) : showSingleMyDesignsTab ? (
        <>
          <View
            style={{
              position: 'absolute',
              left: 0,
              top: modelCapsuleTop,
              width: scaleSize(118),
              height: scaleSize(48),
              backgroundColor: '#FFFFFF',
              borderTopLeftRadius: scaleSize(20),
              borderTopRightRadius: scaleSize(20),
              flexDirection: 'row',
              alignItems: 'center',
              paddingLeft: scaleSize(20),
              paddingRight: scaleSize(10),
              gap: scaleSize(4),
            }}>
            <View style={{ width: scaleSize(18), height: scaleSize(18), alignItems: 'center', justifyContent: 'center' }}>
              <FavoriteStarIcon size={scaleSize(16)} />
            </View>
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                color: '#222222',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(18),
                fontWeight: '500',
                includeFontPadding: false,
              }}>
              我的设计
            </Text>
          </View>

          <Svg
            width={scaleSize(18)}
            height={scaleSize(24)}
            viewBox="110 84 18 24"
            style={{
              position: 'absolute',
              left: scaleSize(118),
              top: modelCurveTop,
            }}>
            <Path
              d="M110 84C110 84 111.059 108 128 108C123.5 108 110 108 110 108V84Z"
              fill="#FFFFFF"
            />
          </Svg>
        </>
      ) : (
        <>
          <View
            style={{
              position: 'absolute',
              left: 0,
              top: modelCapsuleTop,
              width: scaleSize(110),
              height: scaleSize(48),
              backgroundColor: '#FFFFFF',
              borderTopLeftRadius: scaleSize(20),
              borderTopRightRadius: scaleSize(20),
              flexDirection: 'row',
              alignItems: 'center',
              paddingLeft: scaleSize(20),
              paddingRight: scaleSize(10),
              gap: scaleSize(4),
            }}>
            <View style={{ width: scaleSize(18), height: scaleSize(18), alignItems: 'center', justifyContent: 'center' }}>
              <AppleLogo size={scaleSize(16)} />
            </View>
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                color: '#222222',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(18),
                fontWeight: '500',
                includeFontPadding: false,
              }}>
              {activeTab?.label ?? model}
            </Text>
          </View>

          <Svg
            width={scaleSize(18)}
            height={scaleSize(24)}
            viewBox="110 84 18 24"
            style={{
              position: 'absolute',
              left: scaleSize(110),
              top: modelCurveTop,
            }}>
            <Path
              d="M110 84C110 84 111.059 108 128 108C123.5 108 110 108 110 108V84Z"
              fill="#FFFFFF"
            />
          </Svg>
        </>
      )}

      {showAddDesignEntry ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setMenuVisible(false);
            setAddDesignSheetVisible(true);
          }}
          style={{
            position: 'absolute',
            right: 0,
            top: switcherTop,
            width: scaleSize(56),
            height: scaleSize(48),
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Svg
            width={scaleSize(56)}
            height={scaleSize(48)}
            viewBox="319 60 56 48"
            style={{ position: 'absolute', inset: 0 }}>
            <Defs>
              <LinearGradient id="selectShellTopRight" x1="319" y1="84" x2="375" y2="84" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#EDEDED" stopOpacity="0" />
                <Stop offset="0.201923" stopColor="#EDEDED" />
              </LinearGradient>
            </Defs>
            <Path d="M319 60H351C364.255 60 375 70.7452 375 84V108H319V60Z" fill="url(#selectShellTopRight)" />
          </Svg>
          <PlusSwitcherIcon size={scaleSize(28)} />
        </Pressable>
      ) : null}

      <Svg
        width={scaleSize(28)}
        height={scaleSize(28)}
        viewBox="347 108 28 28"
        style={{
          position: 'absolute',
          right: 0,
          top: bottomCurveTop,
        }}>
        <Path d="M347 108H351C364.255 108 375 118.745 375 132V136H347V108Z" fill="#FFFFFF" />
      </Svg>

      <View style={{ flex: 1, marginTop: topPanelHeight, backgroundColor: '#FFFFFF' }}>
        {showMoreActions && menuVisible ? (
          <Pressable
            onPress={() => setMenuVisible(false)}
            style={{
              position: 'absolute',
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              zIndex: 25,
            }}
          />
        ) : null}

        {showMoreActions ? (
          <View
            style={{
              paddingTop: scaleSize(SELECT_SHELL_MORE_ROW_TOP_PADDING),
              paddingHorizontal: scaleSize(SELECT_SHELL_MORE_ROW_HORIZONTAL_PADDING),
              alignItems: 'flex-end',
              zIndex: 26,
              elevation: 8,
            }}>
            <View style={{ position: 'relative', alignItems: 'flex-end' }}>
              <Pressable
                accessibilityRole="button"
                hitSlop={12}
                onPress={() => setMenuVisible((current) => !current)}
                style={{
                  width: scaleSize(24),
                  height: scaleSize(24),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <MoreIcon size={scaleSize(16)} active={menuVisible} />
              </Pressable>

              {menuVisible ? (
                <MoreMenu
                  scaleSize={scaleSize}
                  onChangeModel={() => {
                    setMenuVisible(false);
                    setPendingConfirmAction('change-model');
                  }}
                  onDeleteDesign={() => {
                    setMenuVisible(false);
                    setPendingConfirmAction('delete-design');
                  }}
                />
              ) : null}
            </View>
          </View>
        ) : null}

        <View style={{ flex: 1 }}>{children}</View>
      </View>

      {confirmDialogConfig ? (
        <SelectionActionSheet
          visible
          title={confirmDialogConfig.title}
          description={confirmDialogConfig.message}
          onClose={() => setPendingConfirmAction(null)}
          leftAction={{
            label: '我再想想',
            onPress: () => setPendingConfirmAction(null),
            variant: 'outline',
          }}
          rightAction={{
            label: confirmDialogConfig.confirmLabel,
            onPress: () => {
              const nextAction = pendingConfirmAction;
              setPendingConfirmAction(null);

              if (nextAction === 'change-model') {
                void onChangeModel?.();
                return;
              }

              if (nextAction === 'delete-design') {
                void onDeleteDesign?.();
              }
            },
            variant: 'solid',
          }}
        />
      ) : null}

      <SelectionActionSheet
        visible={addDesignSheetVisible}
        title="添加新设计"
        onClose={() => setAddDesignSheetVisible(false)}
        leftAction={{
          label: '选择其他手机型号',
          onPress: () => handleSelectAddDesignOption(onAddOtherModel),
          disabled: !onAddOtherModel,
          variant: 'outline',
        }}
        rightAction={{
          label: '选择当前手机型号',
          onPress: () => handleSelectAddDesignOption(onAddCurrentModel),
          disabled: !onAddCurrentModel,
          variant: 'solid',
        }}
      />
    </View>
  );
}
