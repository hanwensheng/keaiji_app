import { type ReactNode, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { ConfirmDialogModal } from '@/components/ui/confirm-dialog-modal';
import { useDesignScale } from '@/hooks/use-design-scale';

type SelectionPageShellProps = {
  model: string;
  children: ReactNode;
  onChangeModel?: () => void | Promise<void>;
  /** 点击删除设计时触发。 */
  onDeleteDesign?: () => void | Promise<void>;
  /** 顶部多草稿 tab。 */
  tabs?: {
    draftId: string;
    label: string;
    fullLabel?: string;
    brandName?: string;
  }[];
  /** 当前激活草稿 ID。 */
  activeDraftId?: string | null;
  /** 点击顶部 tab 时触发。 */
  onSelectTab?: (draftId: string) => void;
};

const SELECT_SHELL_TOP_GAP = 8;
const SELECT_SHELL_TAB_HEIGHT = 48;
const SELECT_SHELL_TAB_CURVE_OFFSET = 30;
const SELECT_SHELL_MORE_ROW_TOP_PADDING = 8;
const SELECT_SHELL_MORE_ROW_HORIZONTAL_PADDING = 20;
const SELECT_SHELL_MORE_MENU_TOP = 28;

type PendingConfirmAction = 'change-model' | 'delete-design';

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
  brandName,
  active,
  scaleSize,
}: {
  brandName?: string;
  active: boolean;
  scaleSize: (value: number) => number;
}) {
  const normalizedBrand = brandName?.trim().toLowerCase();
  const iconColor = active ? '#222222' : '#A8A8A8';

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
  items: { draftId: string; label: string; fullLabel?: string; brandName?: string }[];
  activeDraftId?: string | null;
  onSelectTab?: (draftId: string) => void;
  scaleSize: (value: number) => number;
  top: number;
}) {
  return (
    <View
      style={{
        position: 'absolute',
        left: scaleSize(0),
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

          return (
            <Pressable
              key={item.draftId}
              onPress={() => onSelectTab?.(item.draftId)}
              style={{
                position: 'relative',
                height: active ? scaleSize(48) : scaleSize(42),
                minWidth: active ? scaleSize(118) : scaleSize(70),
                maxWidth: active ? scaleSize(210) : scaleSize(70),
                marginTop: active ? 0 : scaleSize(6),
                marginRight: scaleSize(2),
                paddingLeft: active ? scaleSize(14) : scaleSize(10),
                paddingRight: active ? scaleSize(16) : scaleSize(10),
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

              <BrandTabIcon brandName={item.brandName} active={active} scaleSize={scaleSize} />

              <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={{
                  flexShrink: active ? 1 : 0,
                  width: active ? undefined : scaleSize(42),
                  maxWidth: active ? scaleSize(150) : scaleSize(42),
                  marginLeft: scaleSize(5),
                  color: active ? '#222222' : '#A5A5A5',
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(12),
                  fontWeight: active ? '500' : '400',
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
        right: scaleSize(-4),
        top: scaleSize(SELECT_SHELL_MORE_MENU_TOP),
        width: scaleSize(156),
        paddingVertical: scaleSize(12),
        borderRadius: scaleSize(28),
        backgroundColor: '#FFFFFF',
        shadowColor: '#000000',
        shadowOpacity: 0.14,
        shadowRadius: scaleSize(22),
        shadowOffset: { width: 0, height: scaleSize(10) },
        elevation: 18,
        zIndex: 30,
      }}>
      <Pressable
        onPress={onChangeModel}
        style={{
          minHeight: scaleSize(64),
          paddingLeft: scaleSize(22),
          paddingRight: scaleSize(20),
          flexDirection: 'row',
          alignItems: 'center',
          borderRadius: scaleSize(20),
          marginHorizontal: scaleSize(8),
        }}>
        <SwitchModelIcon size={scaleSize(22)} />
        <Text
          style={{
            marginLeft: scaleSize(14),
            color: '#222222',
            fontSize: scaleSize(18),
            lineHeight: scaleSize(22),
            fontWeight: '500',
          }}>
          切换型号
        </Text>
      </Pressable>

      <Pressable
        onPress={onDeleteDesign}
        style={{
          minHeight: scaleSize(64),
          paddingLeft: scaleSize(22),
          paddingRight: scaleSize(20),
          flexDirection: 'row',
          alignItems: 'center',
          borderRadius: scaleSize(20),
          marginHorizontal: scaleSize(8),
        }}>
        <DeleteDesignIcon size={scaleSize(22)} />
        <Text
          style={{
            marginLeft: scaleSize(14),
            color: '#222222',
            fontSize: scaleSize(18),
            lineHeight: scaleSize(22),
            fontWeight: '500',
          }}>
          删除设计
        </Text>
      </Pressable>
    </View>
  );
}

/**
 * 选择类页面的统一外层骨架。
 * 负责渲染顶部机型信息、右上角切换入口和页面主体容器。
 */
export function SelectionPageShell({
  model,
  children,
  onChangeModel,
  onDeleteDesign,
  tabs,
  activeDraftId,
  onSelectTab,
}: SelectionPageShellProps) {
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
  const hasMultipleTabs = Boolean(tabs && tabs.length > 1);
  const shellTopBase = insets.top + scaleSize(SELECT_SHELL_TOP_GAP);
  const topPanelHeight = shellTopBase + scaleSize(SELECT_SHELL_TAB_HEIGHT);
  const modelCapsuleTop = shellTopBase;
  const modelCurveTop = shellTopBase + scaleSize(SELECT_SHELL_TAB_CURVE_OFFSET);
  const multiTabsTop = shellTopBase;
  const switcherTop = shellTopBase;
  const bottomCurveTop = topPanelHeight;
  const [menuVisible, setMenuVisible] = useState(false);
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

      {hasMultipleTabs && tabs ? (
        <MultiDraftTabs
          items={tabs}
          activeDraftId={activeDraftId}
          onSelectTab={onSelectTab}
          scaleSize={scaleSize}
          top={multiTabsTop}
        />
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
            <AppleLogo size={scaleSize(16)} />
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                color: '#222222',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(16),
                fontWeight: '500',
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

      {onChangeModel ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setPendingConfirmAction('change-model')}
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
        {menuVisible ? (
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

        <View style={{ flex: 1 }}>{children}</View>
      </View>

      {confirmDialogConfig ? (
        <ConfirmDialogModal
          visible
          title={confirmDialogConfig.title}
          message={confirmDialogConfig.message}
          cancelLabel="我再想想"
          confirmLabel={confirmDialogConfig.confirmLabel}
          onCancel={() => setPendingConfirmAction(null)}
          onConfirm={() => {
            const nextAction = pendingConfirmAction;
            setPendingConfirmAction(null);

            if (nextAction === 'change-model') {
              void onChangeModel?.();
              return;
            }

            if (nextAction === 'delete-design') {
              void onDeleteDesign?.();
            }
          }}
        />
      ) : null}
    </View>
  );
}
