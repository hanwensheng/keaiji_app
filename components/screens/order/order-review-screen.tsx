import { useEffect, useMemo, useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image, Pressable, Text, TextInput, View } from 'react-native';

import { MineCheckCircleIcon, MineCircleIcon, MinePageShell, MinePrimaryButton } from '@/components/mine';
import { OrderProductPreview, OrderRatingStars, OrderSectionCard, OrderSheetButton, OrderSheetContainer, OrderSuccessIcon } from '@/components/order';
import { DEFAULT_SERVICE_EMAIL, DEFAULT_SERVICE_PHONE, loadGeneralSetting } from '@/features/general-setting';
import type { OrderRecord } from '@/features/order';
import { useOrders } from '@/features/order';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useTransientToast } from '@/hooks/use-transient-toast';

const REVIEW_TAGS = ['包装外观', '产品质量', '手感', '图案清晰', '物流很快'];
const REVIEW_IMAGE_LIMIT = 6;

type ReviewImageAsset = {
  id: string;
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
};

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
  const { showToast } = useTransientToast();
  const [rating, setRating] = useState(4);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [content, setContent] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [reviewImages, setReviewImages] = useState<ReviewImageAsset[]>([]);
  const [successVisible, setSuccessVisible] = useState(false);
  const pendingSheetActionRef = useRef<(() => void) | null>(null);
  const orderId = pickFirstParam(params.orderId);
  const order = useMemo(() => orders.find((item) => item.orderId === orderId) ?? null, [orderId, orders]);

  const runPendingSheetAction = () => {
    const action = pendingSheetActionRef.current;
    pendingSheetActionRef.current = null;
    action?.();
  };

  const handlePickImages = async () => {
    if (reviewImages.length >= REVIEW_IMAGE_LIMIT) {
      showToast(`最多上传${REVIEW_IMAGE_LIMIT}张图片`);
      return;
    }

    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        showToast('请先允许访问系统相册');
        return;
      }

      const remainingCount = REVIEW_IMAGE_LIMIT - reviewImages.length;
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        allowsMultipleSelection: true,
        selectionLimit: remainingCount,
        quality: 1,
      });

      if (result.canceled || !result.assets?.length) {
        return;
      }

      const nextAssets = result.assets.slice(0, remainingCount).map((asset, index) => ({
        id: `${asset.uri}-${Date.now()}-${index}`,
        uri: asset.uri,
        fileName: asset.fileName,
        mimeType: asset.mimeType,
      }));

      setReviewImages((current) => [...current, ...nextAssets]);
    } catch {
      showToast('读取相册失败，请检查权限或稍后再试');
    }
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
      imageAssets: reviewImages.map((asset) => ({
        uri: asset.uri,
        fileName: asset.fileName,
        mimeType: asset.mimeType,
      })),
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
      <MinePageShell title="评价" onBack={() => router.back()} bodyPaddingHorizontal={14}>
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
        bodyPaddingHorizontal={14}
        bodyPaddingTop={12}
        footer={<MinePrimaryButton label="提交" onPress={() => void handleSubmit()} disabled={loading} />}>
        <View
          style={{
            flexGrow: 1,
            paddingBottom: scaleSize(12),
            gap: scaleSize(12),
          }}>
          <OrderSummaryCard order={order} />

          <OrderSectionCard
            style={{
              paddingTop: scaleSize(16),
              paddingBottom: scaleSize(16),
            }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: scaleSize(14),
              }}>
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(16),
                  lineHeight: scaleSize(22),
                  fontWeight: '700',
                }}>
                商品评分
              </Text>
              <OrderRatingStars value={rating} onChange={setRating} />
            </View>

            <View
              style={{
                marginTop: scaleSize(14),
                borderRadius: scaleSize(14),
                backgroundColor: '#FFF2F2',
                paddingHorizontal: scaleSize(14),
                paddingVertical: scaleSize(8),
                alignSelf: 'flex-start',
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
                marginTop: scaleSize(12),
                flexDirection: 'row',
                flexWrap: 'wrap',
                columnGap: scaleSize(8),
                rowGap: scaleSize(8),
              }}>
              {REVIEW_TAGS.map((tag) => {
                const selected = selectedTags.includes(tag);

                return (
                  <Pressable
                  key={tag}
                  onPress={() => setSelectedTags((current) => toggleTag(current, tag))}
                  style={{
                      minHeight: scaleSize(28),
                      borderRadius: 999,
                      paddingHorizontal: scaleSize(12),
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
                marginTop: scaleSize(14),
                borderRadius: scaleSize(8),
                backgroundColor: '#F8F8F8',
                minHeight: scaleSize(162),
                paddingHorizontal: scaleSize(14),
                paddingTop: scaleSize(12),
                paddingBottom: scaleSize(12),
              }}>
              <TextInput
                multiline
                onChangeText={setContent}
                placeholder="请详细描述你的使用感受，真实评价可以帮助更多人"
                placeholderTextColor="#C6C6C6"
                style={{
                  minHeight: scaleSize(108),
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

            <View
              style={{
                marginTop: scaleSize(14),
                flexDirection: 'row',
                flexWrap: 'wrap',
                columnGap: scaleSize(10),
                rowGap: scaleSize(8),
              }}>
              {reviewImages.map((asset) => (
                <View
                  key={asset.id}
                  style={{
                    width: scaleSize(84),
                    height: scaleSize(84),
                    borderRadius: scaleSize(8),
                    backgroundColor: '#F8F8F8',
                  }}>
                  <Image
                    source={{ uri: asset.uri }}
                    resizeMode="cover"
                    style={{
                      width: '100%',
                      height: '100%',
                      borderRadius: scaleSize(8),
                    }}
                  />
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setReviewImages((current) => current.filter((item) => item.id !== asset.id))}
                    style={{
                      position: 'absolute',
                      top: scaleSize(5),
                      right: scaleSize(5),
                      width: scaleSize(22),
                      height: scaleSize(22),
                      borderRadius: 999,
                      backgroundColor: 'rgba(0,0,0,0.55)',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <Text
                      style={{
                        color: '#FFFFFF',
                        fontSize: scaleSize(16),
                        lineHeight: scaleSize(18),
                        fontWeight: '500',
                      }}>
                      ×
                    </Text>
                  </Pressable>
                </View>
              ))}

              {reviewImages.length < REVIEW_IMAGE_LIMIT ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void handlePickImages()}
                  style={{
                    width: scaleSize(84),
                    height: scaleSize(84),
                    borderRadius: scaleSize(8),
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
                  <Text
                    style={{
                      marginTop: scaleSize(8),
                      color: '#A0A0A0',
                      fontSize: scaleSize(12),
                      lineHeight: scaleSize(16),
                      fontWeight: '500',
                    }}>
                    上传图片
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </OrderSectionCard>

          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: anonymous }}
            onPress={() => setAnonymous((current) => !current)}
            style={{
              minHeight: scaleSize(28),
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: scaleSize(2),
              paddingVertical: 0,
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
        </View>
      </MinePageShell>

      <ReviewSuccessSheet visible={successVisible} onClose={handleCloseSuccess} onAfterClose={runPendingSheetAction} />
    </>
  );
}

function OrderSummaryCard({ order }: { order: OrderRecord }) {
  const { scaleSize } = useDesignScale();

  return (
    <OrderSectionCard
      style={{
        paddingTop: scaleSize(16),
        paddingBottom: scaleSize(16),
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <OrderProductPreview previewUri={order.product.previewUri} />

        <View style={{ flex: 1, marginLeft: scaleSize(14), paddingTop: scaleSize(2) }}>
          <Text
            style={{
              color: '#2F2F2F',
              fontSize: scaleSize(15),
              lineHeight: scaleSize(21),
              fontWeight: '500',
            }}>
            {order.product.modelName}
          </Text>

          <Text
            style={{
              marginTop: scaleSize(10),
              color: '#5A5A5A',
              fontSize: scaleSize(12),
              lineHeight: scaleSize(17),
            }}>
            注塑工艺：
            {order.product.effectLabel}
          </Text>
          <Text
            style={{
              marginTop: scaleSize(2),
              color: '#5A5A5A',
              fontSize: scaleSize(12),
              lineHeight: scaleSize(17),
            }}>
            手机壳材质：
            {order.product.materialLabel}
          </Text>
        </View>

        <View style={{ alignItems: 'flex-end', paddingTop: scaleSize(2) }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(18),
              lineHeight: scaleSize(22),
              fontWeight: '700',
            }}>
            ¥{order.payableAmount}
          </Text>
          <Text
            style={{
              marginTop: scaleSize(6),
              color: '#C3C3C3',
              fontSize: scaleSize(12),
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
  const [servicePhone, setServicePhone] = useState(DEFAULT_SERVICE_PHONE);

  useEffect(() => {
    let cancelled = false;

    const hydrateGeneralSetting = async () => {
      try {
        const setting = await loadGeneralSetting();

        if (!cancelled && setting.servicePhone) {
          setServicePhone(setting.servicePhone);
        }
      } catch {
        if (!cancelled) {
          setServicePhone(DEFAULT_SERVICE_PHONE);
        }
      }
    };

    void hydrateGeneralSetting();

    return () => {
      cancelled = true;
    };
  }, []);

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
        电话：{servicePhone}（工作日 9:00-18:00）
      </Text>
      <Text
        style={{
          marginTop: scaleSize(8),
          textAlign: 'center',
          color: '#666666',
          fontSize: scaleSize(14),
          lineHeight: scaleSize(20),
        }}>
        邮箱：{DEFAULT_SERVICE_EMAIL}
      </Text>

      <OrderSheetButton label="我知道了" onPress={onClose} variant="outline" style={{ marginTop: scaleSize(28) }} />
    </OrderSheetContainer>
  );
}
