import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import { PreviewBrandMark } from "@/components/phone-case";
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { StandardBottomSheet } from "@/components/ui/standard-bottom-sheet";
import { useBottomSafeSpacing } from "@/hooks/use-bottom-safe-spacing";
import { useDesignScale } from "@/hooks/use-design-scale";
import { createButtonLabelStyle } from "@/components/ui/button-text";

type SelectionShellTabItem = {
  draftId: string;
  label: string;
  fullLabel?: string;
  brandName?: string;
  brandLogoUri?: string;
  type?: "draft" | "my-designs";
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
  /** 点击当前激活草稿 Tab 上的删除按钮。 */
  onDeleteTab?: (draftId: string) => void | Promise<void>;
  /** 是否显示右上角三点更多操作。 */
  showMoreActions?: boolean;
  /** 没有本地工作区但存在远端设计时，显示“我的设计”入口。 */
  showMyDesignsShortcut?: boolean;
  /** 首页空态时隐藏当前壳层，让开始创作面板独占。 */
  hidden?: boolean;
  /** 正在匹配当前机型或创建草稿时锁定添加入口。 */
  addDesignBusy?: boolean;
};

const SELECT_SHELL_TOP_GAP = 8;
const SELECT_SHELL_TAB_HEIGHT = 48;
const SELECT_SHELL_TAB_CURVE_OFFSET = 30;
const SELECT_SHELL_MORE_ROW_TOP_PADDING = 10;
const SELECT_SHELL_MORE_ROW_HORIZONTAL_PADDING = 20;
const SELECT_SHELL_MORE_MENU_TOP = 34;
const SELECTION_SHEET_HEIGHT = 230;
const SELECTION_SHEET_HORIZONTAL_PADDING = 20;
const SELECTION_SHEET_TOP_PADDING = 40;
const SELECTION_SHEET_BOTTOM_PADDING = 20;
const SELECTION_SHEET_CONFIRM_ACTION_TOP_MARGIN = 48;
const SELECTION_SHEET_ACTION_GAP = 15;
type PendingConfirmAction = "change-model" | "delete-design";

type SelectionSheetAction = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: "outline" | "solid";
};

/**
 * “我的设计”固定 tab 使用的五角星图标。
 * 使用 Figma 导出的路径做近似还原，选中时深色，未选中时浅灰。
 */
function FavoriteStarIcon({
  size,
  color = "#222222",
}: {
  size: number;
  color?: string;
}) {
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
 * 草稿 Tab 删除图标。
 * 内联绘制，避免 Android 打包后本地 SVG URI 无法加载。
 */
function HomeTabDeleteIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Rect width="16" height="16" rx="8" fill="#1C1C1E" />
      <Path
        d="M11.8565 11.1637C12.0478 11.355 12.0478 11.6652 11.8565 11.8565C11.7609 11.9521 11.6355 12 11.5102 12C11.3849 12 11.2595 11.9521 11.1639 11.8565L8.00006 8.69275L4.83626 11.8565C4.74062 11.9521 4.61521 12 4.48993 12C4.36464 12 4.23924 11.9521 4.14359 11.8565C3.9523 11.6652 3.9523 11.355 4.14359 11.1637L7.30727 7.99997L4.14347 4.83624C3.95218 4.64495 3.95218 4.33475 4.14347 4.14347C4.33476 3.95218 4.64497 3.95218 4.83626 4.14347L8.00006 7.30719L11.1637 4.14359C11.355 3.9523 11.6652 3.9523 11.8565 4.14359C12.0478 4.33488 12.0478 4.64508 11.8565 4.83637L8.69273 8.00009L11.8565 11.1638V11.1637Z"
        fill="#FFFFFF"
      />
    </Svg>
  );
}

/**
 * 根据品牌渲染顶部 tab 内的小图标。
 */
function BrandTabIcon({
  type = "draft",
  brandName,
  brandLogoUri,
  active,
  scaleSize,
}: {
  type?: "draft" | "my-designs";
  brandName?: string;
  brandLogoUri?: string;
  active: boolean;
  scaleSize: (value: number) => number;
}) {
  const iconColor =
    type === "my-designs" ? "#222222" : active ? "#222222" : "#A8A8A8";
  if (type === "my-designs") {
    return <FavoriteStarIcon size={scaleSize(14)} color={iconColor} />;
  }

  return (
    <View style={{ opacity: active ? 1 : 0.56 }}>
      <PreviewBrandMark
        brandName={brandName}
        brandLogoUri={brandLogoUri}
        size={scaleSize(14)}
        color={iconColor}
      />
    </View>
  );
}

/**
 * 顶部帽檐式多手机壳 tab。
 */
function MultiDraftTabs({
  items,
  activeDraftId,
  onSelectTab,
  onDeleteTab,
  scaleSize,
  top,
}: {
  items: SelectionShellTabItem[];
  activeDraftId?: string | null;
  onSelectTab?: (draftId: string) => void;
  onDeleteTab?: (draftId: string) => void | Promise<void>;
  scaleSize: (value: number) => number;
  top: number;
}) {
  const tabScrollRef = useRef<ScrollView>(null);
  const tabLayoutsRef = useRef(new Map<string, { x: number; width: number }>());
  const scrollOffsetRef = useRef(0);
  const viewportWidthRef = useRef(0);
  const [tabLayoutVersion, setTabLayoutVersion] = useState(0);
  const revealInset = scaleSize(8);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!activeDraftId) {
        return;
      }

      const activeLayout = tabLayoutsRef.current.get(activeDraftId);
      const viewportWidth = viewportWidthRef.current;

      if (!activeLayout || viewportWidth <= 0) {
        return;
      }

      const currentOffset = scrollOffsetRef.current;
      const visibleStart = currentOffset + revealInset;
      const visibleEnd = currentOffset + viewportWidth - revealInset;
      const activeEnd = activeLayout.x + activeLayout.width;
      let nextOffset = currentOffset;

      if (activeLayout.x < visibleStart) {
        nextOffset = activeLayout.x - revealInset;
      } else if (activeEnd > visibleEnd) {
        nextOffset = activeEnd - viewportWidth + revealInset;
      }

      const boundedOffset = Math.max(0, nextOffset);

      if (Math.abs(boundedOffset - currentOffset) > 1) {
        tabScrollRef.current?.scrollTo({ x: boundedOffset, animated: true });
      }
    });

    return () => cancelAnimationFrame(frame);
  }, [activeDraftId, items, revealInset, tabLayoutVersion]);

  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: scaleSize(50),
        top,
        height: scaleSize(48),
        zIndex: 18,
        justifyContent: "flex-end",
      }}
    >
      <ScrollView
        ref={tabScrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        onLayout={(event) => {
          const nextViewportWidth = event.nativeEvent.layout.width;

          if (Math.abs(viewportWidthRef.current - nextViewportWidth) > 1) {
            viewportWidthRef.current = nextViewportWidth;
            setTabLayoutVersion((version) => version + 1);
          }
        }}
        onScroll={(event) => {
          scrollOffsetRef.current = event.nativeEvent.contentOffset.x;
        }}
        scrollEventThrottle={16}
        contentContainerStyle={{
          alignItems: "flex-end",
          paddingLeft: scaleSize(0),
          paddingRight: scaleSize(18),
        }}
      >
        {items.map((item, index) => {
          const active = item.draftId === activeDraftId;
          const isMyDesignsTab = item.type === "my-designs";
          const activeLabel = item.fullLabel ?? item.label;
          const deleteTab = active && !isMyDesignsTab ? onDeleteTab : undefined;
          const inactiveMinWidth = isMyDesignsTab ? scaleSize(42) : scaleSize(72);
          const inactiveMaxWidth = isMyDesignsTab ? scaleSize(42) : scaleSize(98);
          const inactiveTextWidth = scaleSize(58);

          return (
            <Pressable
              key={item.draftId}
              onLayout={(event) => {
                const { x, width } = event.nativeEvent.layout;
                const currentLayout = tabLayoutsRef.current.get(item.draftId);

                if (
                  !currentLayout ||
                  Math.abs(currentLayout.x - x) > 1 ||
                  Math.abs(currentLayout.width - width) > 1
                ) {
                  tabLayoutsRef.current.set(item.draftId, { x, width });
                  setTabLayoutVersion((version) => version + 1);
                }
              }}
              onPress={() => {
                onSelectTab?.(item.draftId);
              }}
              style={{
                position: "relative",
                height: active ? scaleSize(48) : scaleSize(42),
                minWidth: active
                  ? isMyDesignsTab
                    ? scaleSize(116)
                    : undefined
                  : inactiveMinWidth,
                maxWidth: active
                  ? isMyDesignsTab
                    ? scaleSize(118)
                    : scaleSize(234)
                  : inactiveMaxWidth,
                marginTop: active ? 0 : scaleSize(6),
                marginRight: scaleSize(2),
                paddingLeft:
                  isMyDesignsTab && !active
                    ? 0
                    : isMyDesignsTab
                      ? scaleSize(14)
                      : scaleSize(20),
                paddingRight:
                  isMyDesignsTab && !active
                    ? 0
                    : isMyDesignsTab
                      ? scaleSize(16)
                      : scaleSize(20),
                borderTopLeftRadius: scaleSize(20),
                borderTopRightRadius: scaleSize(20),
                backgroundColor: active ? "#FFFFFF" : "transparent",
                flexDirection: "row",
                alignItems: "center",
                justifyContent:
                  isMyDesignsTab && !active ? "center" : "flex-start",
                overflow: "visible",
              }}
            >
              {active ? (
                <View
                  style={{
                    position: "absolute",
                    left: 0,
                    // The delete button may hang outside the tab, but it must not
                    // change the tab silhouette itself.
                    right: 0,
                    bottom: 0,
                    height: scaleSize(48),
                  }}
                >
                  <Svg
                    width="100%"
                    height={scaleSize(48)}
                    viewBox="0 0 110 48"
                    preserveAspectRatio="none"
                  >
                    <Path
                      d="M0 20C0 8.95431 8.95431 0 20 0H90C101.046 0 110 8.95431 110 20V48H0V20Z"
                      fill="#FFFFFF"
                    />
                  </Svg>
                </View>
              ) : null}

              {active && index > 0 ? (
                <Svg
                  width={scaleSize(18)}
                  height={scaleSize(24)}
                  viewBox="0 0 18 24"
                  style={{
                    position: "absolute",
                    left: -scaleSize(17),
                    bottom: -1,
                  }}
                >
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
                    position: "absolute",
                    right: -scaleSize(17),
                    bottom: -1,
                  }}
                >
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

              {isMyDesignsTab && !active ? null : (
                <Text
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  style={{
                    flexShrink: 1,
                    maxWidth: active ? scaleSize(150) : inactiveTextWidth,
                    marginLeft: scaleSize(6),
                    color: active ? "#222222" : "#A5A5A5",
                    fontSize: scaleSize(12),
                    fontWeight: active ? "500" : "400",
                    includeFontPadding: false,
                  }}
                >
                  {active ? activeLabel : item.label}
                </Text>
              )}

              {deleteTab ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`删除${activeLabel}设计`}
                  hitSlop={8}
                  onPress={(event) => {
                    event.stopPropagation();
                    void deleteTab(item.draftId);
                  }}
                  style={{
                    position: "absolute",
                    top: -scaleSize(8),
                    // Keep half of the close control outside the active tab.
                    right: -scaleSize(16),
                    width: scaleSize(32),
                    height: scaleSize(32),
                    zIndex: 4,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <HomeTabDeleteIcon size={scaleSize(16)} />
                </Pressable>
              ) : null}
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
        borderColor: "rgba(221, 221, 221, 0.68)",
        backgroundColor: "#FFFFFF",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View
        style={{
          position: "absolute",
          width: size * 0.43,
          height: size * 0.07,
          borderRadius: 999,
          backgroundColor: "#222222",
        }}
      />
      <View
        style={{
          position: "absolute",
          width: size * 0.43,
          height: size * 0.07,
          borderRadius: 999,
          backgroundColor: "#222222",
          transform: [{ rotate: "90deg" }],
        }}
      />
    </View>
  );
}

/**
 * 右上角更多菜单按钮图标。
 */
function MoreIcon({
  size,
  active = false,
}: {
  size: number;
  active?: boolean;
}) {
  return (
    <View
      style={{ flexDirection: "row", alignItems: "center", gap: size * 0.18 }}
    >
      {[0, 1, 2].map((dot) => (
        <View
          key={dot}
          style={{
            width: size * 0.25,
            height: size * 0.25,
            borderRadius: 999,
            backgroundColor: active ? "#017BF9" : "#222222",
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
        d="M13.8471 9.45003H2.15332C1.80801 9.45003 1.52832 9.72972 1.52832 10.075C1.52832 10.2063 1.56895 10.3282 1.6377 10.4282C1.66738 10.4985 1.7127 10.5641 1.76895 10.6219L4.52363 13.375C4.64551 13.4969 4.80488 13.5578 4.96582 13.5578C5.12676 13.5578 5.28613 13.4969 5.40801 13.375C5.65176 13.1313 5.65176 12.736 5.40801 12.4907L3.61426 10.7H13.8455C14.1908 10.7 14.4705 10.4203 14.4705 10.075C14.4705 9.72972 14.1924 9.45003 13.8471 9.45003ZM2.15332 6.55003H13.8471C14.1924 6.55003 14.4721 6.27034 14.4721 5.92503C14.4721 5.79378 14.4314 5.67191 14.3627 5.57191C14.3408 5.52034 14.3096 5.47034 14.2721 5.42347L12.0189 2.67034C11.8002 2.40316 11.4064 2.36409 11.1393 2.58284C10.8721 2.80159 10.833 3.19534 11.0518 3.46253L12.5564 5.30003H2.15332C1.80801 5.30003 1.52832 5.57972 1.52832 5.92503C1.52832 6.27034 1.80801 6.55003 2.15332 6.55003Z"
        fill="#222222"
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
        d="M6.60022 2.15996H9.40022C9.72021 2.15996 10.0002 1.87996 10.0002 1.55996C10.0002 1.23996 9.72021 0.959961 9.40022 0.959961H6.60022C6.28022 0.959961 6.00022 1.23996 6.00022 1.55996C6.00022 1.87996 6.24022 2.15996 6.60022 2.15996ZM13.6802 2.87996H2.32021C2.00021 2.87996 1.72021 3.15996 1.72021 3.47996C1.72021 3.79996 2.00021 4.07996 2.32021 4.07996H2.84021V13.2C2.84021 14.2 3.64021 15 4.64021 15H11.3602C12.3602 15 13.1602 14.2 13.1602 13.2V4.07996H13.6802C14.0002 4.07996 14.2802 3.79996 14.2802 3.47996C14.2802 3.15996 14.0002 2.87996 13.6802 2.87996ZM11.9602 13.24C11.9602 13.56 11.6802 13.84 11.3602 13.84H4.64021C4.32021 13.84 4.04022 13.56 4.04022 13.24V4.07996H11.9602V13.24Z"
        fill="#222222"
      />
      <Path
        d="M6.68008 12C7.00008 12 7.28008 11.72 7.28008 11.4V7.07998C7.28008 6.75998 7.00008 6.47998 6.68008 6.47998C6.36008 6.47998 6.08008 6.75998 6.08008 7.07998V11.4C6.08008 11.76 6.32008 12 6.68008 12ZM9.48008 12C9.80008 12 10.0801 11.72 10.0801 11.4V7.07998C10.0801 6.75998 9.80008 6.47998 9.48008 6.47998C9.16008 6.47998 8.88008 6.75998 8.88008 7.07998V11.4C8.88008 11.76 9.16008 12 9.48008 12Z"
        fill="#222222"
      />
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
        position: "absolute",
        right: 0,
        top: scaleSize(SELECT_SHELL_MORE_MENU_TOP),
        width: scaleSize(128),
        height: scaleSize(106),
        paddingVertical: scaleSize(8),
        borderRadius: scaleSize(10),
        backgroundColor: "#FFFFFF",
        shadowColor: "#000000",
        shadowOpacity: 0.14,
        shadowRadius: scaleSize(18),
        shadowOffset: { width: 0, height: scaleSize(6) },
        elevation: 16,
        zIndex: 30,
      }}
    >
      <Pressable
        onPress={onChangeModel}
        style={{
          height: scaleSize(48),
          paddingHorizontal: scaleSize(24),
          flexDirection: "row",
          alignItems: "center",
        }}
      >
        <SwitchModelIcon size={scaleSize(16)} />
        <Text
          style={{
            marginLeft: scaleSize(8),
            color: "#222222",
            fontSize: scaleSize(14),
            fontWeight: "400",
          }}
        >
          切换型号
        </Text>
      </Pressable>

      <Pressable
        onPress={onDeleteDesign}
        style={{
          height: scaleSize(48),
          paddingHorizontal: scaleSize(24),
          flexDirection: "row",
          alignItems: "center",
        }}
      >
        <DeleteDesignIcon size={scaleSize(16)} />
        <Text
          style={{
            marginLeft: scaleSize(8),
            color: "#222222",
            fontSize: scaleSize(14),
            fontWeight: "400",
          }}
        >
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
  const solid = action.variant === "solid";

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
        borderColor: solid ? "transparent" : "#222222",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: solid ? "#222222" : "#FFFFFF",
        opacity: action.disabled ? 0.35 : 1,
      }}
    >
      <Text
        style={createButtonLabelStyle({
          color: solid ? "#FFFFFF" : "#222222",
          fontSize: scaleSize(14),
          fontWeight: "500",
        })}
      >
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
  onAfterClose,
  leftAction,
  rightAction,
}: {
  visible: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  onAfterClose?: () => void;
  leftAction: SelectionSheetAction;
  rightAction: SelectionSheetAction;
}) {
  const { scaleSize } = useDesignScale();
  const sheetHeight = scaleSize(SELECTION_SHEET_HEIGHT);

  return (
    <StandardBottomSheet
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      title={title}
      description={description}
      minHeight={sheetHeight}
      closeOnOverlayPress
      contentAlign="center"
      bottomPadding={scaleSize(SELECTION_SHEET_BOTTOM_PADDING)}
      showCloseIcon
      titleStyle={{}}
      descriptionStyle={{
        marginTop: scaleSize(26)
      }}
    >
      <View
        style={{
          minHeight: sheetHeight - scaleSize(92),
          width: "100%",
          paddingTop: scaleSize(12),
        }}
      >
        <View
          style={{
            flex: 1,
            width: "100%",
            alignItems: "stretch",
            justifyContent: "flex-end",
          }}
        >
          <View
            style={{
              marginTop: description
                ? scaleSize(SELECTION_SHEET_CONFIRM_ACTION_TOP_MARGIN)
                : scaleSize(8),
              flexDirection: "row",
              gap: scaleSize(SELECTION_SHEET_ACTION_GAP),
            }}
          >
            <SelectionSheetActionButton
              action={leftAction}
              scaleSize={scaleSize}
            />
            <SelectionSheetActionButton
              action={rightAction}
              scaleSize={scaleSize}
            />
          </View>
        </View>
      </View>
    </StandardBottomSheet>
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
  onDeleteTab,
  showMoreActions = true,
  showMyDesignsShortcut = false,
  hidden = false,
  addDesignBusy = false,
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
  const pendingAddDesignActionRef = useRef<(() => void | Promise<void>) | null>(null);
  const [pendingConfirmAction, setPendingConfirmAction] =
    useState<PendingConfirmAction | null>(null);
  const activeTab = useMemo(() => {
    return tabs?.find((item) => item.draftId === activeDraftId);
  }, [activeDraftId, tabs]);
  const confirmDialogConfig = useMemo(() => {
    if (pendingConfirmAction === "change-model") {
      return {
        title: "切换手机型号",
        message: "注意！切换后，您之前的设计将会丢失！",
        confirmLabel: "确定切换",
      };
    }

    if (pendingConfirmAction === "delete-design") {
      return {
        title: "确认删除该工作区?",
        message: "注意！删除后，您将无法恢复！",
        confirmLabel: "狠心删除",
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

    // 等加号 Sheet 的原生 Modal 完成关闭后再打开机型结果 Sheet，避免两个 Modal
    // 短暂重叠导致透明触摸层残留、后续点击全部失效。
    pendingAddDesignActionRef.current = action;
  };

  if (hidden) {
    return null;
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          height: topPanelHeight,
          backgroundColor: "#EDEDED",
        }}
      />

      {hasDraftTabs && tabs ? (
        <MultiDraftTabs
          items={tabs}
          activeDraftId={activeDraftId}
          onSelectTab={onSelectTab}
          onDeleteTab={onDeleteTab}
          scaleSize={scaleSize}
          top={multiTabsTop}
        />
      ) : showSingleMyDesignsTab ? (
        <>
          <View
            style={{
              position: "absolute",
              left: 0,
              top: modelCapsuleTop,
              width: scaleSize(118),
              height: scaleSize(48),
              backgroundColor: "#FFFFFF",
              borderTopLeftRadius: scaleSize(20),
              borderTopRightRadius: scaleSize(20),
              flexDirection: "row",
              alignItems: "center",
              paddingLeft: scaleSize(20),
              paddingRight: scaleSize(10),
              gap: scaleSize(4),
            }}
          >
            <View
              style={{
                width: scaleSize(18),
                height: scaleSize(18),
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <FavoriteStarIcon size={scaleSize(16)} />
            </View>
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                color: "#222222",
                fontSize: scaleSize(14),
                fontWeight: "500",
                includeFontPadding: false,
              }}
            >
              我的设计
            </Text>
          </View>

          <Svg
            width={scaleSize(18)}
            height={scaleSize(24)}
            viewBox="110 84 18 24"
            style={{
              position: "absolute",
              left: scaleSize(118),
              top: modelCurveTop,
            }}
          >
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
              position: "absolute",
              left: 0,
              top: modelCapsuleTop,
              width: scaleSize(110),
              height: scaleSize(48),
              backgroundColor: "#FFFFFF",
              borderTopLeftRadius: scaleSize(20),
              borderTopRightRadius: scaleSize(20),
              flexDirection: "row",
              alignItems: "center",
              paddingLeft: scaleSize(20),
              paddingRight: scaleSize(10),
              gap: scaleSize(4),
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                color: "#222222",
                fontSize: scaleSize(14),
                fontWeight: "500",
                includeFontPadding: false,
              }}
            >
              {activeTab?.label ?? model}
            </Text>
          </View>

          <Svg
            width={scaleSize(18)}
            height={scaleSize(24)}
            viewBox="110 84 18 24"
            style={{
              position: "absolute",
              left: scaleSize(110),
              top: modelCurveTop,
            }}
          >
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
          accessibilityLabel="添加新设计"
          onPress={() => {
            setMenuVisible(false);
            if (addDesignBusy) {
              return;
            }
            setAddDesignSheetVisible(true);
          }}
          disabled={addDesignBusy}
          style={{
            position: "absolute",
            right: 0,
            top: switcherTop,
            width: scaleSize(56),
            height: scaleSize(48),
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Svg
            width={scaleSize(56)}
            height={scaleSize(48)}
            viewBox="319 60 56 48"
            style={{ position: "absolute", inset: 0 }}
          >
            <Defs>
              <LinearGradient
                id="selectShellTopRight"
                x1="319"
                y1="84"
                x2="375"
                y2="84"
                gradientUnits="userSpaceOnUse"
              >
                <Stop offset="0" stopColor="#EDEDED" stopOpacity="0" />
                <Stop offset="0.201923" stopColor="#EDEDED" />
              </LinearGradient>
            </Defs>
            <Path
              d="M319 60H351C364.255 60 375 70.7452 375 84V108H319V60Z"
              fill="url(#selectShellTopRight)"
            />
          </Svg>
          <PlusSwitcherIcon size={scaleSize(28)} />
        </Pressable>
      ) : null}

      <Svg
        width={scaleSize(28)}
        height={scaleSize(28)}
        viewBox="347 108 28 28"
        style={{
          position: "absolute",
          right: 0,
          top: bottomCurveTop,
        }}
      >
        <Path
          d="M347 108H351C364.255 108 375 118.745 375 132V136H347V108Z"
          fill="#FFFFFF"
        />
      </Svg>

      <View
        style={{
          flex: 1,
          marginTop: topPanelHeight,
          backgroundColor: "#FFFFFF",
        }}
      >
        {showMoreActions && menuVisible ? (
          <Pressable
            onPress={() => setMenuVisible(false)}
            style={{
              position: "absolute",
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
              paddingHorizontal: scaleSize(
                SELECT_SHELL_MORE_ROW_HORIZONTAL_PADDING,
              ),
              alignItems: "flex-end",
              zIndex: 26,
              elevation: 8,
            }}
          >
            <View style={{ position: "relative", alignItems: "flex-end" }}>
              <Pressable
                accessibilityRole="button"
                hitSlop={12}
                onPress={() => setMenuVisible((current) => !current)}
                style={{
                  width: scaleSize(24),
                  height: scaleSize(24),
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <MoreIcon size={scaleSize(16)} active={menuVisible} />
              </Pressable>

              {menuVisible ? (
                <MoreMenu
                  scaleSize={scaleSize}
                  onChangeModel={() => {
                    setMenuVisible(false);
                    setPendingConfirmAction("change-model");
                  }}
                  onDeleteDesign={() => {
                    setMenuVisible(false);
                    setPendingConfirmAction("delete-design");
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
            label: "我再想想",
            onPress: () => setPendingConfirmAction(null),
            variant: "outline",
          }}
          rightAction={{
            label: confirmDialogConfig.confirmLabel,
            onPress: () => {
              const nextAction = pendingConfirmAction;
              setPendingConfirmAction(null);

              if (nextAction === "change-model") {
                void onChangeModel?.();
                return;
              }

              if (nextAction === "delete-design") {
                void onDeleteDesign?.();
              }
            },
            variant: "solid",
          }}
        />
      ) : null}

      <SelectionActionSheet
        visible={addDesignSheetVisible}
        title="添加新设计"
        onClose={() => {
          pendingAddDesignActionRef.current = null;
          setAddDesignSheetVisible(false);
        }}
        onAfterClose={() => {
          const action = pendingAddDesignActionRef.current;
          pendingAddDesignActionRef.current = null;
          if (action) {
            void action();
          }
        }}
        leftAction={{
          label: "选择其他手机型号",
          onPress: () => handleSelectAddDesignOption(onAddOtherModel),
          disabled: !onAddOtherModel,
          variant: "outline",
        }}
        rightAction={{
          label: "选择当前手机型号",
          onPress: () => handleSelectAddDesignOption(onAddCurrentModel),
          disabled: !onAddCurrentModel,
          variant: "solid",
        }}
      />
    </View>
  );
}
