import { useMemo, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { MineCheckCircleIcon, MineCircleIcon, MinePageShell, MinePrimaryButton } from '@/components/mine';
import { OrderProductPreview, OrderRatingStars, OrderSectionCard, OrderSheetButton, OrderSheetContainer, OrderSuccessIcon } from '@/components/order';
import { AppToast } from '@/components/ui/app-toast';
import type { OrderRecord } from '@/features/order';
import { useOrders } from '@/features/order';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

const REVIEW_TAGS = ['包装外观', '产品质量', '手感', '图案清晰', '物流很快'];

function pickFirstParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function toggleTag(tags: string[], tag: string) {
  return tags.includes(tag) ? tags.filter((item) => item !== tag) : [...tags, tag];
}

export function OrderReviewScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ orderId?: string | string[] }>();
  const { scaleSize } = useDesignScale();
  const { orders, loading, submitReview } = useOrders();
  const { toastVisible, toastMessage, showToast } = useTransientToast();
  const [rating, setRating] = useState(4);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [content, setContent] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [successVisible, setSuccessVisible] = useState(false);
  const pendingSheetActionRef = useRef<(() => void) | null>(null);
  const orderId = pickFirstParam(params.orderId);
  const order = useMemo(() => orders.find((item) => item.orderId === orderId) ?? null, [orderId, orders]);

  const runPendingSheetAction = () => {
    const action = pendingSheetActionRef.current;
    pendingSheetActionRef.current = null;
    action?.();
  };

  const handleSubmit = async () => {
    if (!order) {
      return;
    }

    if (rating <= 0) {
      showToast('请先完成商品评分');
      return;
    }

    await submitReview(order.orderId, {
      rating,
      tags: selectedTags,
      content: content.trim(),
      anonymous,
    });

    setSuccessVisible(true);
  };

  const handleCloseSuccess = () => {
    pendingSheetActionRef.current = () => {
      router.replace({
        pathname: '/mine-orders',
        params: {
          tab: 'completed',
        },
      });
    };
    setSuccessVisible(false);
  };

  if (!order) {
    return (
      <MinePageShell title="评价" onBack={() => router.back()}>
        <OrderSectionCard
          style={{
            paddingTop: scaleSize(28),
            paddingBottom: scaleSize(28),
            alignItems: 'center',
          }}>
          <Text
            style={{
              color: '#999999',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(20),
            }}>
            当前订单不存在
          </Text>
        </OrderSectionCard>
      </MinePageShell>
    );
  }

  return (
    <>
      <MinePageShell
        title="评价"
        onBack={() => router.back()}
        footer={<MinePrimaryButton label="提交" onPress={() => void handleSubmit()} disabled={loading} />}>
        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingBottom: scaleSize(16),
            gap: scaleSize(14),
          }}>
          <OrderSummaryCard order={order} />

          <OrderSectionCard
            style={{
              paddingTop: scaleSize(20),
              paddingBottom: scaleSize(20),
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(16),
                  lineHeight: scaleSize(22),
                  fontWeight: '700',
                }}>
                商品评分
              </Text>
              <View style={{ width: scaleSize(16) }} />
              <OrderRatingStars value={rating} onChange={setRating} />
            </View>

            <View
              style={{
                marginTop: scaleSize(18),
                borderRadius: scaleSize(14),
                backgroundColor: '#FFF2F2',
                paddingHorizontal: scaleSize(14),
                paddingVertical: scaleSize(10),
              }}>
              <Text
                style={{
                  color: '#FF5B5B',
                  fontSize: scaleSize(13),
                  lineHeight: scaleSize(18),
                  fontWeight: '500',
                }}>
                写真实评价且满10字，返50元现金
              </Text>
            </View>

            <View
              style={{
                marginTop: scaleSize(14),
                flexDirection: 'row',
                flexWrap: 'wrap',
                gap: scaleSize(8),
              }}>
              {REVIEW_TAGS.map((tag) => {
                const selected = selectedTags.includes(tag);

                return (
                  <Pressable
                    key={tag}
                    onPress={() => setSelectedTags((current) => toggleTag(current, tag))}
                    style={{
                      height: scaleSize(28),
                      borderRadius: 999,
                      paddingHorizontal: scaleSize(14),
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: selected ? '#222222' : '#F6F6F6',
                      borderWidth: 1,
                      borderColor: selected ? '#222222' : '#EEEEEE',
                    }}>
                    <Text
                      style={{
                        color: selected ? '#FFFFFF' : '#8C8C8C',
                        fontSize: scaleSize(12),
                        lineHeight: scaleSize(16),
                        fontWeight: selected ? '600' : '400',
                      }}>
                      {tag}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View
              style={{
                marginTop: scaleSize(12),
                borderRadius: scaleSize(16),
                backgroundColor: '#F8F8F8',
                minHeight: scaleSize(160),
                paddingHorizontal: scaleSize(16),
                paddingTop: scaleSize(14),
                paddingBottom: scaleSize(14),
              }}>
              <TextInput
                multiline
                onChangeText={setContent}
                placeholder="请详细描述你的使用感受，真实评价可以帮助更多人"
                placeholderTextColor="#C6C6C6"
                style={{
                  minHeight: scaleSize(110),
                  color: '#555555',
                  fontSize: scaleSize(14),
                  lineHeight: scaleSize(20),
                  textAlignVertical: 'top',
                }}
                value={content}
              />

              <View
                style={{
                  alignSelf: 'flex-start',
                  marginTop: scaleSize(10),
                  height: scaleSize(22),
                  borderRadius: 999,
                  paddingHorizontal: scaleSize(10),
                  backgroundColor: '#FF5757',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Text
                  style={{
                    color: '#FFFFFF',
                    fontSize: scaleSize(11),
                    lineHeight: scaleSize(14),
                    fontWeight: '500',
                  }}>
                  实物怎么样？
                </Text>
              </View>
            </View>

            <Pressable
              onPress={() => showToast('暂不支持上传图片或视频')}
              style={{
                marginTop: scaleSize(14),
                flexDirection: 'row',
                alignItems: 'center',
              }}>
              <View
                style={{
                  width: scaleSize(94),
                  height: scaleSize(94),
                  borderRadius: scaleSize(16),
                  backgroundColor: '#F8F8F8',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Text
                  style={{
                    color: '#222222',
                    fontSize: scaleSize(34),
                    lineHeight: scaleSize(34),
                    fontWeight: '300',
                  }}>
                  +
                </Text>
              </View>

              <View style={{ flex: 1, marginLeft: scaleSize(12) }}>
                <Text
                  style={{
                    color: '#A0A0A0',
                    fontSize: scaleSize(15),
                    lineHeight: scaleSize(20),
                    fontWeight: '500',
                  }}>
                  上传图片/视频
                </Text>
                <Text
                  style={{
                    marginTop: scaleSize(8),
                    color: '#B6B6B6',
                    fontSize: scaleSize(13),
                    lineHeight: scaleSize(18),
                  }}>
                  能更有效帮助其他人哦～
                </Text>
              </View>
            </Pressable>
          </OrderSectionCard>

          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: anonymous }}
            onPress={() => setAnonymous((current) => !current)}
            style={{
              minHeight: scaleSize(34),
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: scaleSize(4),
            }}>
            {anonymous ? <MineCheckCircleIcon size={scaleSize(20)} /> : <MineCircleIcon size={scaleSize(20)} color="#D1D1D1" />}
            <Text
              style={{
                marginLeft: scaleSize(10),
                color: '#B4B4B4',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(18),
              }}>
              匿名评价
            </Text>
          </Pressable>
        </ScrollView>
      </MinePageShell>

      <ReviewSuccessSheet visible={successVisible} onClose={handleCloseSuccess} onAfterClose={runPendingSheetAction} />
      <AppToast visible={toastVisible} message={toastMessage} />
    </>
  );
}

function OrderSummaryCard({ order }: { order: OrderRecord }) {
  const { scaleSize } = useDesignScale();

  return (
    <OrderSectionCard
      style={{
        paddingTop: scaleSize(18),
        paddingBottom: scaleSize(18),
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <OrderProductPreview previewUri={order.product.previewUri} />

        <View style={{ flex: 1, marginLeft: scaleSize(14) }}>
          <Text
            style={{
              color: '#333333',
              fontSize: scaleSize(17),
              lineHeight: scaleSize(23),
              fontWeight: '500',
            }}>
            {order.product.modelName}
          </Text>

          <Text
            style={{
              marginTop: scaleSize(8),
              color: '#5A5A5A',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(20),
            }}>
            注塑工艺：
            {order.product.effectLabel}
          </Text>
          <Text
            style={{
              marginTop: scaleSize(4),
              color: '#5A5A5A',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(20),
            }}>
            手机壳材质：
            {order.product.materialLabel}
          </Text>
        </View>

        <View style={{ alignItems: 'flex-end' }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(20),
              lineHeight: scaleSize(24),
              fontWeight: '700',
            }}>
            ¥{order.payableAmount.toFixed(0)}
          </Text>
          <Text
            style={{
              marginTop: scaleSize(8),
              color: '#C3C3C3',
              fontSize: scaleSize(13),
              lineHeight: scaleSize(16),
            }}>
            ×{order.quantity}
          </Text>
        </View>
      </View>
    </OrderSectionCard>
  );
}

function ReviewSuccessSheet({
  visible,
  onClose,
  onAfterClose,
}: {
  visible: boolean;
  onClose: () => void;
  onAfterClose?: () => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <OrderSheetContainer visible={visible} onClose={onClose} onAfterClose={onAfterClose} title="评价成功">
      <View style={{ alignItems: 'center', marginBottom: scaleSize(14) }}>
        <OrderSuccessIcon size={scaleSize(64)} />
      </View>
      <Text
        style={{
          textAlign: 'center',
          color: '#555555',
          fontSize: scaleSize(18),
          lineHeight: scaleSize(26),
          fontWeight: '500',
        }}>
        注意查收短信或联系客服
      </Text>
      <Text
        style={{
          marginTop: scaleSize(18),
          textAlign: 'center',
          color: '#666666',
          fontSize: scaleSize(14),
          lineHeight: scaleSize(20),
        }}>
        电话：400-XXXX-XXX（工作日 9:00-18:00）
      </Text>
      <Text
        style={{
          marginTop: scaleSize(8),
          textAlign: 'center',
          color: '#666666',
          fontSize: scaleSize(14),
          lineHeight: scaleSize(20),
        }}>
        邮箱：service@xxx.com
      </Text>

      <OrderSheetButton label="我知道了" onPress={onClose} variant="outline" style={{ marginTop: scaleSize(28) }} />
    </OrderSheetContainer>
  );
}
