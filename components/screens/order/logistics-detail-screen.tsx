import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect } from '@react-navigation/native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';

import { MinePageShell } from '@/components/mine';
import {
  OrderActionButton,
  OrderExpandArrowIcon,
  OrderInfoRow,
  OrderLocationIcon,
  OrderMoreInfoToggle,
  OrderProductHeader,
  OrderSectionCard,
} from '@/components/order';
import type { OrderExpressTrace } from '@/features/order';
import { fetchOrderExpressTraces, useOrders } from '@/features/order';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useSafeRouterBack } from '@/hooks/use-safe-router-back';
import { useTransientToast } from '@/hooks/use-transient-toast';

const COLLAPSED_TRACE_COUNT = 3;

function pickFirstParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function formatPrice(amount: number) {
  return amount.toFixed(2);
}

function formatDisplayTime(value?: string) {
  if (!value) {
    return '-';
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '-';
  }

  const pad = (item: number) => String(item).padStart(2, '0');

  return [
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
  ].join(' ');
}

/** 物流时间统一展示为 MM-DD HH:mm。 */
function formatTraceTime(value: string) {
  const trimmed = value.trim();

  if (!trimmed) {
    return '';
  }

  const match = trimmed.match(/^\d{4}[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}):(\d{2})/);

  if (!match) {
    return trimmed;
  }

  const [, month, day, hour, minute] = match;
  return `${month.padStart(2, '0')}-${day.padStart(2, '0')} ${hour.padStart(2, '0')}:${minute}`;
}

function maskPhone(phone: string) {
  return phone.length >= 7 ? `${phone.slice(0, 3)}****${phone.slice(-4)}` : phone;
}

export function LogisticsDetailScreen() {
  const router = useRouter();
  const safeBack = useSafeRouterBack('/mine-orders');
  const params = useLocalSearchParams<{ orderId?: string | string[] }>();
  const { scaleSize } = useDesignScale();
  const { showToast } = useTransientToast();
  const orderId = pickFirstParam(params.orderId);
  // 物流页只需要这一条订单，不再请求整个订单列表。
  const { orders, refreshDetail } = useOrders({ orderDetailId: orderId });
  const order = useMemo(
    () => orders.find((item) => item.orderId === orderId) ?? null,
    [orderId, orders],
  );
  const [traces, setTraces] = useState<OrderExpressTrace[]>([]);
  const [tracesLoading, setTracesLoading] = useState(true);
  const [timelineExpanded, setTimelineExpanded] = useState(false);
  const [infoExpanded, setInfoExpanded] = useState(false);
  // refreshDetail / 仓库刷新会生成新的 order 对象引用，避免对同一订单重复请求物流轨迹。
  const fetchedTraceKeyRef = useRef<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (orderId) {
        void refreshDetail(orderId).catch(() => undefined);
      }
    }, [orderId, refreshDetail])
  );

  useEffect(() => {
    if (!order) {
      return undefined;
    }

    const traceKey = [
      order.orderId,
      order.updatedAt,
      order.courier ?? '',
      order.trackingNumber ?? '',
    ].join('|');

    if (fetchedTraceKeyRef.current === traceKey) {
      return undefined;
    }

    let active = true;
    setTracesLoading(true);

    fetchOrderExpressTraces(order)
      .then((list) => {
        if (active) {
          fetchedTraceKeyRef.current = traceKey;
          setTraces(list);
        }
      })
      .catch(() => {
        // 失败不缓存 key，下一次 order 变更会重试。
        if (active) {
          setTraces([]);
        }
      })
      .finally(() => {
        if (active) {
          setTracesLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [order]);

  const handleCopy = async (value: string, emptyMessage: string) => {
    if (!value) {
      showToast(emptyMessage);
      return;
    }

    try {
      await Clipboard.setStringAsync(value);
      showToast('复制成功!');
    } catch {
      showToast('复制失败，请稍后重试');
    }
  };

  if (!order) {
    return (
      <MinePageShell title="物流信息" onBack={safeBack} bodyPaddingHorizontal={14}>
        <OrderSectionCard
          style={{
            paddingTop: scaleSize(28),
            paddingBottom: scaleSize(28),
            alignItems: 'center',
          }}>
          <ActivityIndicator color="#222222" />
        </OrderSectionCard>
      </MinePageShell>
    );
  }

  const visibleTraces = timelineExpanded ? traces : traces.slice(0, COLLAPSED_TRACE_COUNT);
  const addressText = order.address ? `${order.address.region}${order.address.addressLine}` : '';

  return (
    <MinePageShell title="物流信息" onBack={safeBack} bodyPaddingHorizontal={14}>
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          gap: scaleSize(14),
          paddingBottom: scaleSize(16),
        }}>
        <OrderSectionCard
          style={{
            paddingTop: scaleSize(16),
            paddingBottom: scaleSize(16),
          }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                color: '#000000',
                fontSize: scaleSize(12),
              }}>
              {order.courier ?? ''} {order.trackingNumber ?? ''}
            </Text>
            <Pressable
              accessibilityLabel="复制快递单号"
              hitSlop={8}
              onPress={() =>
                void handleCopy(order.trackingNumber ?? '', '暂无可复制的快递单号')
              }
              style={{ marginLeft: scaleSize(12) }}>
              <Text
                style={{
                  color: '#000000',
                  fontSize: scaleSize(12),
                }}>
                复制
              </Text>
            </Pressable>
          </View>

          <View style={{ marginTop: scaleSize(20) }}>
            {tracesLoading ? (
              <View style={{ paddingVertical: scaleSize(12), alignItems: 'center' }}>
                <ActivityIndicator color="#222222" />
              </View>
            ) : visibleTraces.length > 0 ? (
              visibleTraces.map((item, index) => (
                <ExpressTimelineItem
                  key={`${item.operationTime}-${index}`}
                  item={item}
                  active={index === 0}
                  isLast={index === visibleTraces.length - 1}
                />
              ))
            ) : (
              <Text
                style={{
                  paddingVertical: scaleSize(12),
                  textAlign: 'center',
                  color: 'rgba(0, 0, 0, 0.5)',
                  fontSize: scaleSize(12),
                }}>
                暂无物流信息
              </Text>
            )}
          </View>

          {!tracesLoading && traces.length > COLLAPSED_TRACE_COUNT ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={timelineExpanded ? '收起物流明细' : '展开更多物流明细'}
              onPress={() => setTimelineExpanded((current) => !current)}
              style={{
                paddingTop: scaleSize(20),
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text
                style={{
                  color: 'rgba(0, 0, 0, 0.5)',
                  fontSize: scaleSize(12),
                }}>
                {timelineExpanded ? '收起物流明细' : '展开更多物流明细'}
              </Text>
              <View
                style={{
                  opacity: 0.5,
                  transform: [{ rotate: timelineExpanded ? '180deg' : '0deg' }],
                }}>
                <OrderExpandArrowIcon size={scaleSize(16)} />
              </View>
            </Pressable>
          ) : null}

          <View
            style={{
              height: 1,
              backgroundColor: 'rgba(0, 0, 0, 0.1)',
              marginVertical: scaleSize(16),
            }}
          />

          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            <View style={{ paddingTop: scaleSize(1) }}>
              <OrderLocationIcon size={scaleSize(16)} />
            </View>
            <View style={{ flex: 1, marginLeft: scaleSize(10) }}>
              <Text
                style={{
                  color: '#000000',
                  fontSize: scaleSize(14),
                }}>
                送至 {addressText}
              </Text>
              <View
                style={{
                  marginTop: scaleSize(10),
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: scaleSize(10),
                }}>
                <Text
                  style={{
                    color: '#000000',
                    fontSize: scaleSize(12),
                  }}>
                  {order.address?.recipientName ?? ''}
                </Text>
                <Text
                  style={{
                    color: 'rgba(0, 0, 0, 0.5)',
                    fontSize: scaleSize(12),
                  }}>
                  {order.address ? maskPhone(order.address.phone) : ''}
                </Text>
              </View>
            </View>
          </View>
        </OrderSectionCard>

        <OrderSectionCard
          style={{
            paddingTop: scaleSize(16),
            paddingBottom: scaleSize(16),
          }}>
          <OrderProductHeader
            order={order}
            compact
            bottomActions={
              <OrderActionButton
                label="再买一单"
                size="large"
                onPress={() =>
                  router.push({
                    pathname: '/order-confirm',
                    params: { orderId: order.orderId },
                  })
                }
              />
            }
          />

          <View
            style={{
              marginTop: scaleSize(16),
              borderTopWidth: 1,
              borderTopColor: '#F0F0F0',
              paddingTop: scaleSize(10),
            }}>
            <OrderInfoRow
              label="实付款"
              value={`¥${formatPrice(order.payableAmount)}`}
              valueColor="#222222"
            />
            {infoExpanded ? <OrderInfoRow label="订单运费" value="¥0" /> : null}
            {infoExpanded ? (
              <OrderInfoRow label="优惠金额" value={`¥${formatPrice(order.couponDiscount)}`} />
            ) : null}
            {infoExpanded ? (
              <OrderInfoRow label="商品总价" value={`¥${formatPrice(order.goodsAmount)}`} />
            ) : null}
            {infoExpanded ? (
              <View
                style={{
                  marginTop: scaleSize(6),
                  marginBottom: scaleSize(6),
                  borderTopWidth: 1,
                  borderTopColor: '#F0F0F0',
                }}
              />
            ) : null}
            <OrderInfoRow
              label="订单编号"
              rightSlot={
                <Pressable
                  onPress={() => void handleCopy(order.orderNo, '暂无可复制的订单编号')}
                  style={{
                    marginLeft: scaleSize(8),
                    flexDirection: 'row',
                    alignItems: 'center',
                  }}>
                  <Text
                    style={{
                      color: '#4A4A4A',
                      fontSize: scaleSize(13),
                    }}>
                    {order.orderNo}{' '}
                  </Text>
                  <Text
                    style={{
                      color: '#4A4A4A',
                      fontSize: scaleSize(13),
                      textDecorationLine: 'underline',
                    }}>
                    复制
                  </Text>
                </Pressable>
              }
            />
            {infoExpanded ? (
              <OrderInfoRow label="下单时间" value={formatDisplayTime(order.createdAt)} />
            ) : null}
            {infoExpanded && order.paidAt ? (
              <OrderInfoRow label="付款时间" value={formatDisplayTime(order.paidAt)} />
            ) : null}
            {infoExpanded && order.courier ? (
              <OrderInfoRow label="快递公司" value={order.courier} />
            ) : null}
            {infoExpanded && order.trackingNumber ? (
              <OrderInfoRow label="快递单号" value={order.trackingNumber} />
            ) : null}
            {infoExpanded && order.shippedAt ? (
              <OrderInfoRow label="发货时间" value={formatDisplayTime(order.shippedAt)} />
            ) : null}
            {infoExpanded && order.completedAt ? (
              <OrderInfoRow label="成交时间" value={formatDisplayTime(order.completedAt)} />
            ) : null}
            {infoExpanded ? <OrderInfoRow label="支付方式" value="微信支付" /> : null}
            <View
              style={{
                minHeight: scaleSize(32),
                flexDirection: 'row',
                alignItems: 'center',
              }}>
              {infoExpanded ? null : (
                <Text
                  style={{
                    color: '#B6B6B6',
                    fontSize: scaleSize(13),
                  }}>
                  更多信息
                </Text>
              )}
              <View style={{ flex: 1 }} />
              <OrderMoreInfoToggle
                expanded={infoExpanded}
                onPress={() => setInfoExpanded((current) => !current)}
              />
            </View>
          </View>
        </OrderSectionCard>
      </ScrollView>
    </MinePageShell>
  );
}

function ExpressTimelineItem({
  item,
  active,
  isLast,
}: {
  item: OrderExpressTrace;
  active: boolean;
  isLast: boolean;
}) {
  const { scaleSize } = useDesignScale();
  const timeText = formatTraceTime(item.operationTime);

  return (
    <View style={{ flexDirection: 'row', alignItems: 'stretch' }}>
      <View style={{ width: scaleSize(20), alignItems: 'center' }}>
        <View
          style={{
            marginTop: scaleSize(2),
            width: scaleSize(10),
            height: scaleSize(10),
            borderRadius: 999,
            borderWidth: active ? 0 : 1,
            borderColor: 'rgba(0, 0, 0, 0.3)',
            backgroundColor: active ? '#1C1C1E' : '#FFFFFF',
          }}
        />
        {!isLast ? (
          <View
            style={{
              position: 'absolute',
              top: scaleSize(12),
              bottom: 0,
              left: '50%',
              marginLeft: -0.5,
              width: 0,
              borderLeftWidth: 1,
              borderStyle: 'dashed',
              borderColor: 'rgba(0, 0, 0, 0.3)',
            }}
          />
        ) : null}
      </View>

      <View
        style={{
          flex: 1,
          paddingLeft: scaleSize(10),
          paddingBottom: isLast ? 0 : scaleSize(14),
        }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: scaleSize(8),
          }}>
          {active && item.statusText ? (
            <Text
              style={{
                color: '#000000',
                fontSize: scaleSize(14),
                fontWeight: '500',
              }}>
              {item.statusText}
            </Text>
          ) : null}
          {timeText ? (
            <Text
              style={{
                color: 'rgba(0, 0, 0, 0.5)',
                fontSize: scaleSize(12),
              }}>
              {timeText}
            </Text>
          ) : null}
        </View>
        {item.content ? (
          <Text
            style={{
              marginTop: scaleSize(active ? 8 : 4),
              color: 'rgba(0, 0, 0, 0.5)',
              fontSize: scaleSize(12),
              lineHeight: scaleSize(18),
            }}>
            {item.content}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
