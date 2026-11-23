import { useEffect, useMemo, useState, type Dispatch, type PropsWithChildren, type ReactNode, type SetStateAction } from 'react';
import { Image as ExpoImage } from 'expo-image';
import { Pressable, Text, View, type ImageResizeMode, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { MineCard, MineCheckCircleIcon, MineCircleIcon, MineChevronDownIcon, MineChevronIcon, MineChevronUpIcon } from '@/components/mine';
import type { OrderAddressSnapshot, OrderCouponSnapshot, OrderRecord, OrderStatus, OrderTabKey } from '@/features/order';
import { useDesignScale } from '@/hooks/use-design-scale';
import { createButtonLabelStyle } from '@/components/ui/button-text';

import {
  OrderAddressAddIcon,
  OrderAddressEditButton,
  OrderCustomizingBannerIcon,
  OrderCustomizingIcon,
  OrderDeliveredIcon,
  OrderInfoCircleIcon,
  OrderMiniProgramIcon,
  OrderStarIcon,
  OrderWechatIcon,
} from './order-icons';
import { OrderSheetContainer, OrderSheetDualActions } from './order-sheet-ui';

const DEFAULT_ADDRESS_BADGE_SVG = `
<svg width="28" height="14" viewBox="0 0 28 14" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M0 7C0 3.13401 3.13401 0 7 0H21C24.866 0 28 3.13401 28 7C28 10.866 24.866 14 21 14H0V7Z" fill="#222222"/>
</svg>`;
const COUNTDOWN_SUBSCRIBERS = new Set<Dispatch<SetStateAction<number>>>();
let countdownTicker: ReturnType<typeof setInterval> | null = null;

function ensureCountdownTicker() {
  if (!countdownTicker) {
    countdownTicker = setInterval(() => {
      const now = Date.now();
      COUNTDOWN_SUBSCRIBERS.forEach((listener) => listener(now));
    }, 1000);
  }
}

function releaseCountdownTicker() {
  if (COUNTDOWN_SUBSCRIBERS.size === 0 && countdownTicker) {
    clearInterval(countdownTicker);
    countdownTicker = null;
  }
}

export const ORDER_TAB_ITEMS: { key: OrderTabKey; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'pending-payment', label: '待付款' },
  { key: 'pending-shipment', label: '待发货' },
  { key: 'pending-receive', label: '待收货' },
  { key: 'completed', label: '已完成' },
];

export function getOrderStatusLabel(status: OrderStatus) {
  switch (status) {
    case 'pending-payment':
      return '待付款';
    case 'pending-shipment':
      return '待发货';
    case 'pending-receive':
      return '待收货';
    case 'completed':
      return '交易完成';
    case 'cancelled':
      return '已取消';
    case 'refunding':
      return '退款中';
    case 'refunded':
      return '已退款';
    case 'closed':
      return '交易关闭';
    default:
      return '';
  }
}

function formatCurrencyAmount(amount: number) {
  return Number(amount).toFixed(2).replace(/\.00$/, '');
}

export function useCountdownLabel(targetAt?: string) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!targetAt) {
      return;
    }

    COUNTDOWN_SUBSCRIBERS.add(setNow);
    setNow(Date.now());
    ensureCountdownTicker();

    return () => {
      COUNTDOWN_SUBSCRIBERS.delete(setNow);
      releaseCountdownTicker();
    };
  }, [targetAt]);

  return useMemo(() => {
    if (!targetAt) {
      return null;
    }

    const distance = Math.max(0, new Date(targetAt).getTime() - now);
    const hours = Math.floor(distance / 3600000);
    const minutes = Math.floor((distance % 3600000) / 60000);
    const seconds = Math.floor((distance % 60000) / 1000);

    return [hours, minutes, seconds].map((value) => String(value).padStart(2, '0')).join(':');
  }, [now, targetAt]);
}

export function OrderSectionCard({
  children,
  style,
  elevated = true,
}: PropsWithChildren<{
  style?: ViewStyle;
  elevated?: boolean;
}>) {
  const { scaleSize } = useDesignScale();

  return (
    <MineCard
      style={{
        borderRadius: scaleSize(18),
        paddingHorizontal: scaleSize(16),
        shadowColor: elevated ? '#000000' : 'transparent',
        shadowOffset: { width: 0, height: elevated ? 6 : 0 },
        shadowOpacity: elevated ? 0.025 : 0,
        shadowRadius: elevated ? scaleSize(18) : 0,
        elevation: elevated ? 1 : 0,
        ...(style ?? {}),
      }}>
      {children}
    </MineCard>
  );
}

export function OrderStatusTabs({
  activeTab,
  counts,
  onChange,
}: {
  activeTab: OrderTabKey;
  counts: Record<OrderTabKey, number>;
  onChange: (tab: OrderTabKey) => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}>
      {ORDER_TAB_ITEMS.map((item) => {
        const isActive = item.key === activeTab;
        const badgeCount = item.key === 'all' || item.key === 'completed' ? 0 : counts[item.key];

        return (
          <Pressable
            key={item.key}
            onPress={() => onChange(item.key)}
            style={{
              position: 'relative',
              // flex: 1,
              paddingVertical: scaleSize(12),
              alignItems: 'center',
            }}>
            <Text
              style={{
                color: isActive ? '#222222' : '#8E8E8E',
                fontSize: scaleSize(14),
                fontWeight: isActive ? '500' : '400',
              }}>
              {item.label}
            </Text>

            {badgeCount > 0 ? (
              <View
                style={{
                  position: 'absolute',
                  top: scaleSize(7),
                  right: scaleSize(-12),
                  minWidth: scaleSize(14),
                  height: scaleSize(14),
                  borderRadius: 999,
                  backgroundColor: '#FF4343',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: scaleSize(3),
                }}>
                <Text
                  style={{
                    color: '#FFFFFF',
                    fontSize: scaleSize(9),
                    fontWeight: '600',
                  }}>
                  {badgeCount}
                </Text>
              </View>
            ) : null}

            <View
              style={{
                marginTop: scaleSize(4),
                width: scaleSize(20),
                height: scaleSize(2),
                borderRadius: 999,
                backgroundColor: isActive ? '#222222' : 'transparent',
              }}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

export function OrderProductPreview({
  previewUri,
  compact = false,
  resizeMode = 'cover',
  onError,
  allowLocalUri = false,
}: {
  previewUri?: string;
  compact?: boolean;
  resizeMode?: ImageResizeMode;
  onError?: () => void;
  /** Order history/detail must only render the server-side order snapshot. */
  allowLocalUri?: boolean;
}) {
  const { scaleSize } = useDesignScale();
  const isRemoteUri = /^https?:\/\//i.test(previewUri ?? '');
  const displayUri = previewUri && (allowLocalUri || isRemoteUri) ? previewUri : undefined;
  const [failedUri, setFailedUri] = useState<string>();
  useEffect(() => {
    setFailedUri(undefined);
  }, [displayUri]);

  const failed = Boolean(displayUri && failedUri === displayUri);
  const source = displayUri && !failed ? displayUri : undefined;
  const handleImageError = () => {
    if (displayUri) {
      setFailedUri(displayUri);
    }
    onError?.();
  };
  const reviewHint = !allowLocalUri && !source ? (
    <Text
      style={{
        color: '#888888',
        fontSize: scaleSize(10),
        lineHeight: scaleSize(14),
        textAlign: 'center',
      }}>
      图片待审核
    </Text>
  ) : null;

  if (compact) {
    return (
      <View
        style={{
          width: scaleSize(60),
          height: scaleSize(60),
          marginLeft: scaleSize(-6),
          borderRadius: scaleSize(10),
          backgroundColor: '#F5F5F5',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}>
        {source ? (
          <ExpoImage
            key={source}
            source={source}
            recyclingKey={source}
            onError={handleImageError}
            cachePolicy={allowLocalUri ? 'disk' : 'none'}
            transition={0}
            contentFit="contain"
            style={{
              width: scaleSize(24),
              height: scaleSize(48),
            }}
          />
        ) : reviewHint}
      </View>
    );
  }

  return source ? (
    <ExpoImage
      key={source}
      source={source}
      recyclingKey={source}
      onError={handleImageError}
      cachePolicy={allowLocalUri ? 'disk' : 'none'}
      transition={0}
      contentFit={resizeMode === 'contain' ? 'contain' : 'cover'}
      style={{
        width: scaleSize(46),
        height: scaleSize(82),
        borderRadius: scaleSize(12),
        // Design previews retain transparent pixels around the phone case.
        // Let the surrounding order card show through instead of rendering a box.
        backgroundColor: 'transparent',
      }}
    />
  ) : (
    <View style={{ width: scaleSize(46), height: scaleSize(82), alignItems: 'center', justifyContent: 'center' }}>
      {reviewHint}
    </View>
  );
}

export type OrderProductHeaderBanner = {
  text?: string;
  primaryText?: string;
  secondaryText?: string;
  icon?: 'customizing' | 'customizing-banner' | 'delivered';
};

export function OrderProductHeader({
  order,
  rightTopLabel,
  rightAccessory,
  banner,
  bannerText,
  bannerIcon = 'customizing',
  bottomActions,
  onPress,
  showRatingHint = false,
  compact = false,
}: {
  order: OrderRecord;
  rightTopLabel?: string;
  rightAccessory?: ReactNode;
  banner?: OrderProductHeaderBanner;
  bannerText?: string;
  bannerIcon?: 'customizing' | 'delivered';
  bottomActions?: ReactNode;
  onPress?: () => void;
  showRatingHint?: boolean;
  compact?: boolean;
}) {
  const { scaleSize } = useDesignScale();
  const resolvedBanner =
    banner ?? (bannerText ? { text: bannerText, icon: bannerIcon } : undefined);
  const isMiniProgramOrder = Boolean(order.merchantId);

  const isRedTitle = rightTopLabel === '待付款' || rightTopLabel === '待发货' || rightTopLabel === '待收货';

  const content = (
    <>
      {rightTopLabel ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: scaleSize(8),
            marginBottom: scaleSize(12),
          }}>
          {isMiniProgramOrder ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: scaleSize(5),
                paddingHorizontal: scaleSize(12),
                paddingVertical: scaleSize(5),
                borderRadius: 999,
                backgroundColor: '#E8EAEB',
              }}>
              <OrderMiniProgramIcon size={scaleSize(16)} />
              <Text style={{ color: '#000000', fontSize: scaleSize(12), includeFontPadding: false }}>
                小程序订单
              </Text>
            </View>
          ) : null}
          <Text
            style={{
              marginLeft: 'auto',
              flexShrink: 1,
              color: isRedTitle ? '#F2330D' : '#B1B1B1',
              fontSize: scaleSize(compact ? 14 : 15),
              fontWeight: compact ? '400' : '500',
            }}>
            {rightTopLabel}
          </Text>
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <OrderProductPreview
          previewUri={order.product.previewUri}
          compact={compact}
          allowLocalUri={false}
        />

        <View
          style={{
            flex: 1,
            marginLeft: scaleSize(compact ? 10 : 14),
            paddingTop: scaleSize(compact ? 0 : 2),
          }}>
          <Text
            style={{
              color: '#2D2D2D',
              fontSize: scaleSize(compact ? 12 : 17),
              fontWeight: compact ? '500' : '400',
            }}>
            {order.product.modelName}
          </Text>

          <Text
            style={{
              marginTop: scaleSize(compact ? 5 : 8),
              color: '#4C4C4C',
              fontSize: scaleSize(compact ? 12 : 14),
            }}>
            呈现效果：
            {order.product.effectLabel ?? '-'}
          </Text>

          <Text
            style={{
              marginTop: scaleSize(compact ? 8 : 2),
              color: '#4C4C4C',
              fontSize: scaleSize(compact ? 12 : 14),
            }}>
            规格：
            {order.product.materialLabel ?? '-'}
          </Text>
        </View>

        <View
          style={{
            alignItems: 'flex-end',
            marginLeft: scaleSize(8),
            minWidth: scaleSize(compact ? 56 : 72),
            paddingTop: compact ? scaleSize(11) : 0,
          }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(compact ? 20 : 17),
              fontWeight: compact ? '600' : '700',
            }}>
            ¥{formatCurrencyAmount(order.product.unitSalePrice)}
          </Text>

          <Text
            style={{
              marginTop: scaleSize(compact ? 8 : 6),
              color: '#BCBCBC',
              fontSize: scaleSize(compact ? 12 : 14),
            }}>
            ×{order.quantity}
          </Text>
        </View>
      </View>

      {resolvedBanner ? (
        <View
          style={{
            marginTop: scaleSize(compact ? 14 : 14),
            height: scaleSize(compact ? 20 : 26),
            marginLeft: compact ? scaleSize(56) : 0,
            borderRadius: scaleSize(4),
            backgroundColor: '#F5F5F5',
            paddingHorizontal: scaleSize(compact ? 10 : 12),
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'flex-start',
          }}>
          {resolvedBanner.icon === 'delivered' ? (
            <OrderDeliveredIcon size={scaleSize(compact ? 12 : 13)} />
          ) : resolvedBanner.icon === 'customizing-banner' ? (
            <OrderCustomizingBannerIcon size={scaleSize(compact ? 12 : 13)} />
          ) : resolvedBanner.icon === 'customizing' ? (
            <OrderCustomizingIcon size={scaleSize(compact ? 12 : 13)} />
          ) : null}
          {resolvedBanner.text ? (
            <Text
              style={{
                marginLeft: resolvedBanner.icon ? scaleSize(compact ? 4 : 5) : 0,
                color: '#8D8D8D',
                fontSize: scaleSize(compact ? 12 : 13),
              }}>
              {resolvedBanner.text}
            </Text>
          ) : (
            <>
              <Text
                style={{
                  marginLeft: resolvedBanner.icon ? scaleSize(compact ? 4 : 5) : 0,
                  color: '#4A4A4A',
                  fontSize: scaleSize(compact ? 12 : 13),
                }}>
                {resolvedBanner.primaryText}
              </Text>
              {resolvedBanner.secondaryText ? (
                <Text
                  style={{
                    marginLeft: scaleSize(8),
                    color: '#8D8D8D',
                    fontSize: scaleSize(compact ? 12 : 13),
                  }}>
                  {resolvedBanner.secondaryText}
                </Text>
              ) : null}
            </>
          )}
        </View>
      ) : null}
      {/* TODO: 评价功能暂时下线，隐藏入口 */}
      {/* {showRatingHint ? (
        <View
          style={{
            marginTop: scaleSize(compact ? 14 : 12),
            height: scaleSize(compact ? 20 : 24),
            marginLeft: compact ? scaleSize(56) : 0,
            borderRadius: scaleSize(4),
            backgroundColor: '#F5F5F5',
            paddingHorizontal: scaleSize(compact ? 12 : 12),
            flexDirection: 'row',
            alignItems: 'center',
          }}>
          <Text
            style={{
              color: '#8A8A8A',
              fontSize: scaleSize(compact ? 12 : 13),
            }}>
            商品好不好，评价一下
          </Text>
          <View style={{ flexDirection: 'row', marginLeft: scaleSize(compact ? 12 : 8), gap: compact ? scaleSize(4) : 0 }}>
            {Array.from({ length: 5 }).map((_, index) => (
              <OrderStarIcon
                key={index}
                size={scaleSize(compact ? 12 : 14)}
                filled={Boolean(order.review && index < order.review.rating)}
                color={order.review ? '#FF5C68' : '#ABABAB'}
                secondaryColor="#ABABAB"
              />
            ))}
          </View>
        </View>
      ) : null} */}

      {!isMiniProgramOrder && bottomActions ? (
        <View
          style={{
            marginTop: scaleSize(compact ? 12 : 14),
            flexDirection: 'row',
            justifyContent: 'flex-end',
            gap: scaleSize(12),
          }}>
          {bottomActions}
        </View>
      ) : null}

      {rightAccessory}
    </>
  );

  if (!onPress) {
    return content;
  }

  return <Pressable onPress={onPress}>{content}</Pressable>;
}

export function OrderActionButton({
  label,
  variant = 'outline',
  onPress,
  textColor,
  width,
}: {
  label: string;
  variant?: 'outline' | 'filled' | 'ghost-red';
  onPress?: () => void;
  textColor?: string;
  size?: 'default' | 'large';
  width?: number;
}) {
  const { scaleSize } = useDesignScale();
  const isFilled = variant === 'filled';

  return (
    <Pressable
      onPress={onPress}
      style={{
        width: width ? scaleSize(width) : undefined,
        minWidth: width ? scaleSize(width) : scaleSize(88),
        height: scaleSize(36),
        borderRadius: scaleSize(18),
        backgroundColor: isFilled ? '#222222' : '#FFFFFF',
        borderWidth: isFilled ? 0 : 1,
        borderColor: variant === 'ghost-red' ? '#FF6E78' : '#D0D0D0',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: width ? scaleSize(8) : scaleSize(16),
      }}>
      <Text
        style={createButtonLabelStyle({
          color: textColor ?? (isFilled ? '#FFFFFF' : variant === 'ghost-red' ? '#FF6E78' : '#4A4A4A'),
          fontSize: scaleSize(14),
          fontWeight: '400',
        })}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Keeps the refund countdown in a fixed slot while its seconds change. */
export function OrderCountdownActionButton({
  label,
  countdown,
  onPress,
  width = 184,
}: {
  label: string;
  countdown?: string | null;
  onPress?: () => void;
  width?: number;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      onPress={onPress}
      style={{
        width: scaleSize(width),
        height: scaleSize(36),
        borderRadius: scaleSize(18),
        borderWidth: 1,
        borderColor: '#D0D0D0',
        backgroundColor: '#FFFFFF',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          columnGap: scaleSize(8),
        }}>
        <Text
        style={createButtonLabelStyle({
          color: '#4A4A4A',
          fontSize: scaleSize(14),
          fontWeight: '400',
        })}>
        {label}
        </Text>
        <View style={{ width: scaleSize(64), alignItems: 'center' }}>
        <Text
          numberOfLines={1}
          style={[
            createButtonLabelStyle({ color: '#4A4A4A', fontSize: scaleSize(14), fontWeight: '400' }),
            { width: '100%', textAlign: 'center', fontVariant: ['tabular-nums'] },
          ]}>
          {countdown ?? '--:--:--'}
        </Text>
        </View>
      </View>
    </Pressable>
  );
}

/** Pending-payment buttons reserve a tabular countdown slot so seconds never shift the label. */
export function OrderPaymentCountdownButton({
  countdown,
  onPress,
  disabled = false,
  width = 144,
}: {
  countdown?: string | null;
  onPress?: () => void;
  disabled?: boolean;
  width?: number;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={{
        width: scaleSize(width),
        height: scaleSize(36),
        borderRadius: scaleSize(18),
        backgroundColor: '#222222',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.55 : 1,
      }}>
      {disabled ? (
        <Text style={createButtonLabelStyle({ color: '#FFFFFF', fontSize: scaleSize(14), fontWeight: '400' })}>
          支付中...
        </Text>
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', columnGap: scaleSize(6) }}>
            <Text style={createButtonLabelStyle({ color: '#FFFFFF', fontSize: scaleSize(14), fontWeight: '400' })}>
              去支付
            </Text>
            <View style={{ width: scaleSize(70), alignItems: 'center' }}>
              <Text
                style={[
                  createButtonLabelStyle({ color: '#FFFFFF', fontSize: scaleSize(14), fontWeight: '400' }),
                  { width: '100%', textAlign: 'center', fontVariant: ['tabular-nums'] },
                ]}>
                {countdown ?? '--:--:--'}
              </Text>
            </View>
          </View>
        </>
      )}
    </Pressable>
  );
}

export function OrderInfoRow({
  label,
  value,
  valueColor = '#555555',
  rightSlot,
}: {
  label: string;
  value?: string;
  valueColor?: string;
  rightSlot?: ReactNode;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <View
      style={{
        minHeight: scaleSize(34),
        flexDirection: 'row',
        alignItems: 'center',
      }}>
      <Text
        style={{
          color: '#B6B6B6',
          fontSize: scaleSize(12),
        }}>
        {label}
      </Text>

      <View style={{ flex: 1 }} />

      {value ? (
        <Text
          style={{
            color: valueColor,
            fontSize: scaleSize(12),
            fontWeight: '400',
          }}>
          {value}
        </Text>
      ) : null}

      {rightSlot}
    </View>
  );
}

export function OrderMoreInfoToggle({
  expanded,
  onPress,
}: {
  expanded: boolean;
  onPress: () => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={expanded ? '收起更多信息' : '展开更多信息'}
      hitSlop={{ top: 12, right: 12, bottom: 12, left: 12 }}
      onPress={onPress}
      pressRetentionOffset={{ top: 18, right: 18, bottom: 18, left: 18 }}
      style={{
        minWidth: scaleSize(56),
        minHeight: scaleSize(32),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'flex-end',
        paddingLeft: scaleSize(12),
      }}>
      <Text
        style={{
          color: '#7C7C7C',
          fontSize: scaleSize(12),
        }}>
        {expanded ? '收起' : '展开'}
      </Text>
      {expanded ? <MineChevronUpIcon size={scaleSize(12)} /> : <MineChevronDownIcon size={scaleSize(12)} />}
    </Pressable>
  );
}

export function OrderPaymentRow({
  selected,
  onPress,
}: {
  selected: boolean;
  onPress?: () => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      onPress={onPress}
      style={{
        minHeight: scaleSize(58),
        flexDirection: 'row',
        alignItems: 'center',
      }}>
      <OrderWechatIcon size={scaleSize(18)} />
      <Text
        style={{
          marginLeft: scaleSize(8),
          color: '#4E4E4E',
          fontSize: scaleSize(13),
          fontWeight: '500',
        }}>
        微信支付
      </Text>
      <View style={{ flex: 1 }} />
      {selected ? <MineCheckCircleIcon size={scaleSize(22)} /> : <MineCircleIcon size={scaleSize(22)} />}
    </Pressable>
  );
}

export function OrderCouponOption({
  coupon,
  disabled = false,
  selected = false,
  description,
  onPress,
}: {
  coupon: OrderCouponSnapshot;
  disabled?: boolean;
  selected?: boolean;
  description?: string;
  onPress?: () => void;
}) {
  const { scaleSize } = useDesignScale();
  const primaryColor = disabled ? '#BEBEBE' : '#222222';

  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: scaleSize(96),
        borderRadius: scaleSize(8),
        backgroundColor: '#FFFFFF',
        paddingHorizontal: scaleSize(16),
        paddingVertical: scaleSize(14),
        opacity: disabled ? 0.58 : 1,
        borderWidth: selected ? 1 : 0,
        borderColor: selected ? '#222222' : 'transparent',
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View
          style={{
            width: scaleSize(74),
            minHeight: scaleSize(68),
            borderRadius: scaleSize(14),
            backgroundColor: disabled ? '#F5F5F5' : '#FFF6F6',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <Text
              style={{
                color: primaryColor,
            fontSize: scaleSize(13),
                fontWeight: '600',
                marginRight: scaleSize(2),
              }}>
              ¥
            </Text>
            <Text
              style={{
                color: primaryColor,
                fontSize: scaleSize(32),
                fontWeight: '700',
              }}>
              {coupon.discountAmount}
            </Text>
          </View>
          <Text
            style={{
              marginTop: scaleSize(2),
              color: disabled ? '#C0C0C0' : '#666666',
              fontSize: scaleSize(12),
            }}>
            {coupon.amountLabel}
          </Text>
        </View>

        <View
          style={{
            width: 1,
            alignSelf: 'stretch',
            marginHorizontal: scaleSize(14),
            borderStyle: 'dashed',
            borderWidth: 1,
            borderColor: '#E2E2E2',
          }}
        />

        <View style={{ flex: 1 }}>
          <Text
            style={{
              color: primaryColor,
              fontSize: scaleSize(16),
              fontWeight: '600',
            }}>
            {coupon.title}
          </Text>
          <Text
            style={{
              marginTop: scaleSize(4),
              color: disabled ? '#BEBEBE' : '#808080',
              fontSize: scaleSize(13),
            }}>
            {coupon.subtitle}
          </Text>
          <Text
            style={{
              marginTop: scaleSize(6),
              color: disabled ? '#C8C8C8' : '#A5A5A5',
              fontSize: scaleSize(13),
            }}>
            {coupon.expiryText}
          </Text>
          {description ? (
            <Text
              style={{
                marginTop: scaleSize(8),
                color: '#B5B5B5',
                fontSize: scaleSize(12),
              }}>
              {description}
            </Text>
          ) : null}
        </View>

        {disabled ? <MineCircleIcon size={scaleSize(20)} color="#D9D9D9" /> : selected ? <MineCheckCircleIcon size={scaleSize(20)} /> : <MineCircleIcon size={scaleSize(20)} color="#D9D9D9" />}
      </View>
    </Pressable>
  );
}

export function OrderAddressSummary({
  address,
  onPress,
  emptyLabel = '添加收货地址',
  onAction,
  showChevron = Boolean(onPress),
}: {
  address?: OrderRecord['address'];
  onPress?: () => void;
  emptyLabel?: string;
  onAction?: () => void;
  showChevron?: boolean;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      onPress={onPress}
      style={{
        minHeight: scaleSize(address ? 84 : 58),
        justifyContent: 'center',
      }}>
      {address ? (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Text
              style={{
                color: '#222222',
                fontSize: scaleSize(12),
                fontWeight: '400',
              }}>
              {address.region}
              {address.addressLine}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: scaleSize(12) }}>
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(12),
                  fontWeight: '500',
                }}>
                {address.recipientName} {address.phone.slice(0, 3)}****{address.phone.slice(-4)}
              </Text>
              {address.isDefault ? (
                <View
                  style={{
                    marginLeft: scaleSize(4),
                    width: scaleSize(28),
                    height: scaleSize(14),
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <SvgXml xml={DEFAULT_ADDRESS_BADGE_SVG} width={scaleSize(28)} height={scaleSize(14)} />
                  <Text
                    style={{
                      position: 'absolute',
                      color: '#FFFFFF',
                      fontSize: scaleSize(10),
                      fontWeight: '400',
                    }}>
                    默认
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
          {onAction ? (
            <Pressable
              accessibilityLabel="修改地址"
              hitSlop={8}
              onPress={(event) => {
                event.stopPropagation();
                onAction();
              }}
              style={{ marginLeft: scaleSize(12), paddingVertical: scaleSize(6) }}>
              <OrderAddressEditButton />
            </Pressable>
          ) : null}
          {showChevron ? <MineChevronIcon size={scaleSize(18)} color="#A7A7A7" /> : null}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
          <OrderAddressAddIcon size={scaleSize(18)} color="#333333" />
          <Text
            style={{
              marginLeft: scaleSize(6),
              color: '#333333',
              fontSize: scaleSize(14),
              fontWeight: '500',
            }}>
            {emptyLabel}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export function OrderDetailTimeline({
  title,
  detail,
  address,
  showMore = false,
  onPressMore,
  delivered = false,
  onAction,
}: {
  title: ReactNode;
  detail?: string;
  address?: OrderAddressSnapshot;
  showMore?: boolean;
  onPressMore?: () => void;
  delivered?: boolean;
  onAction?: () => void;
}) {
  const { scaleSize } = useDesignScale();
  // The second timeline node represents the delivery address. Keep its content below
  // that node when there is no logistics detail (the pending-shipment layout).
  const addressMarginTop = detail ? scaleSize(10) : scaleSize(30);
  const renderAddressContent = () => {
    if (!address) {
      return null;
    }

    return (
      <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        <Text style={{ flex: 1, color: '#4F4F4F', fontSize: scaleSize(12) }}>
          {address.region}
          {address.addressLine}
          {'\n'}
          {address.recipientName} {address.phone.slice(0, 3)}****{address.phone.slice(-4)}
        </Text>
        {onAction ? (
          <Pressable
            accessibilityLabel="修改地址"
            hitSlop={8}
            onPress={onAction}
            style={{ paddingVertical: scaleSize(4) }}>
            <OrderAddressEditButton />
          </Pressable>
        ) : null}
      </View>
    );
  };

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ width: scaleSize(24), alignItems: 'center', paddingTop: scaleSize(1) }}>
          <CircleDot active />
          <TimelineConnector />
          <CircleDot active={false} />
        </View>

        <View style={{ flex: 1, marginLeft: scaleSize(8) }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
            }}>
            {delivered ? <OrderDeliveredIcon size={scaleSize(14)} /> : null}
            <Text
              style={{
                flex: 1,
                marginLeft: delivered ? scaleSize(6) : 0,
                color: '#2C2C2C',
                fontSize: scaleSize(12),
                fontWeight: '500',
              }}>
              {title}
            </Text>
            {showMore ? (
              <Pressable onPress={onPressMore} style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text
                  style={{
                    color: '#888888',
                    fontSize: scaleSize(12),
                  }}>
                  详情
                </Text>
                <MineChevronIcon size={scaleSize(12)} color="#A7A7A7" />
              </Pressable>
            ) : null}
          </View>

          {detail ? (
            <Text
              style={{
                marginTop: scaleSize(4),
                color: '#6A6A6A',
                fontSize: scaleSize(12),
              }}>
              {detail}
            </Text>
          ) : null}

          {address ? (
            <View style={{ marginTop: addressMarginTop }}>
              {renderAddressContent()}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function CircleDot({ active }: { active: boolean }) {
  const { scaleSize } = useDesignScale();

  if (active) {
    return (
        <View
          style={{
            width: scaleSize(10),
            height: scaleSize(10),
            borderRadius: 999,
            borderWidth: 1,
            borderColor: '#2E2E2E',
            backgroundColor: '#FFFFFF',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
        <View
          style={{
            width: scaleSize(6),
            height: scaleSize(6),
            borderRadius: 999,
            backgroundColor: '#2E2E2E',
          }}
        />
      </View>
    );
  }

  return (
    <View
      style={{
        width: scaleSize(10),
        height: scaleSize(10),
        borderRadius: 999,
        borderWidth: 1,
        borderColor: '#D9D9D9',
        backgroundColor: '#FFFFFF',
      }}
    />
  );
}

function TimelineConnector() {
  const { scaleSize } = useDesignScale();

  return (
    <View
      style={{
        height: scaleSize(38),
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: scaleSize(2),
      }}>
      {Array.from({ length: 4 }).map((_, index) => (
        <View
          key={index}
          style={{
            width: 1,
            height: scaleSize(7),
            backgroundColor: '#3A3A3A',
          }}
        />
      ))}
    </View>
  );
}

export function OrderRatingStars({
  value,
  onChange,
}: {
  value: number;
  onChange?: (value: number) => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSize(8) }}>
      {Array.from({ length: 5 }).map((_, index) => {
        const starValue = index + 1;

        return (
          <Pressable key={starValue} onPress={() => onChange?.(starValue)}>
            <OrderStarIcon size={scaleSize(20)} filled={starValue <= value} />
          </Pressable>
        );
      })}
    </View>
  );
}

export function OrderSelectionRow({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <Pressable
      onPress={onPress}
      style={{
        minHeight: scaleSize(64),
        borderRadius: scaleSize(16),
        backgroundColor: '#FFFFFF',
        paddingHorizontal: scaleSize(16),
        flexDirection: 'row',
        alignItems: 'center',
      }}>
      <Text
        style={{
          flex: 1,
          color: '#222222',
          fontSize: scaleSize(14),
          fontWeight: '400',
          includeFontPadding: false,
        }}>
        {label}
      </Text>
      {selected ? <MineCheckCircleIcon size={scaleSize(16)} /> : <MineCircleIcon size={scaleSize(16)} color="#CCCCCC" />}
    </Pressable>
  );
}

export function OrderInfoHint() {
  const { scaleSize } = useDesignScale();

  return <OrderInfoCircleIcon size={scaleSize(16)} />;
}

export function DeleteOrderSheet({
  visible,
  title,
  message,
  submitting = false,
  onClose,
  onAfterClose,
  onConfirm,
}: {
  visible: boolean;
  title: string;
  message: string;
  submitting?: boolean;
  onClose: () => void;
  onAfterClose?: () => void;
  onConfirm: () => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <OrderSheetContainer
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      title={title}
      closeDisabled={submitting}
      bodyTopSpacing={scaleSize(24)}
      closeIconPlacement="topRight"
      titleAlign="center"
      titleHorizontalInset={20}
      contentStyle={{
        paddingTop: scaleSize(34),
        paddingHorizontal: scaleSize(20),
      }}>
      <Text
        style={{
          color: '#222222',
          fontSize: scaleSize(16),
          fontWeight: '400',
          textAlign: 'center',
          includeFontPadding: false,
        }}>
        {message}
      </Text>

      <OrderSheetDualActions
        cancelLabel="取消"
        confirmLabel="确认删除"
        disabled={submitting}
        confirmLoading={submitting}
        confirmLoadingLabel="删除中..."
        marginTop={scaleSize(38)}
        onCancel={onClose}
        onConfirm={onConfirm}
      />
    </OrderSheetContainer>
  );
}
