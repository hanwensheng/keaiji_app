import { useEffect, useMemo, useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image, Pressable, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { MineCheckCircleIcon, MineCircleIcon, MinePageShell, MinePrimaryButton } from '@/components/mine';
import { OrderProductPreview, OrderRatingStars, OrderSectionCard, OrderSheetButton, OrderSheetContainer } from '@/components/order';
import { DEFAULT_SERVICE_EMAIL, DEFAULT_SERVICE_PHONE, loadGeneralSetting } from '@/features/general-setting';
import type { OrderRecord } from '@/features/order';
import { useOrders } from '@/features/order';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useSafeRouterBack } from '@/hooks/use-safe-router-back';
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

function appendTagToContent(content: string, tag: string) {
  const trimmedContent = content.trim();

  if (!trimmedContent) {
    return `${tag} `;
  }

  if (trimmedContent.includes(tag)) {
    return content;
  }

  const needsSpacer = /[，,。.!！?？、\s]$/u.test(content) || content.length === 0;
  return `${content}${needsSpacer ? '' : ' '}${tag} `;
}

export function OrderReviewScreen() {
  const router = useRouter();
  const safeBack = useSafeRouterBack('/mine-orders');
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
      <MinePageShell title="评价" onBack={safeBack} bodyPaddingHorizontal={14}>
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
        onBack={safeBack}
        bodyPaddingHorizontal={20}
        bodyPaddingTop={12}
        footer={<MinePrimaryButton label="提交" onPress={() => void handleSubmit()} disabled={loading} style={{ height: scaleSize(50) }} />}>
        <View
          style={{
            flexGrow: 1,
            paddingBottom: scaleSize(14),
            gap: scaleSize(14),
          }}>
          <OrderSummaryCard order={order} />

          <OrderSectionCard
            style={{
              paddingTop: scaleSize(20),
              paddingBottom: scaleSize(18),
            }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: scaleSize(18),
              }}>
              <Text
                style={{
                  color: '#222222',
                  fontSize: scaleSize(14),
                  lineHeight: scaleSize(20),
                  fontWeight: '400',
                }}>
                商品评分
              </Text>
              <OrderRatingStars value={rating} onChange={setRating} />
            </View>

            <View
              style={{
                marginTop: scaleSize(14),
                height: scaleSize(28),
                borderRadius: scaleSize(8),
                backgroundColor: '#FFE9E9',
                paddingHorizontal: scaleSize(12),
                flexDirection: 'row',
                alignItems: 'center',
                gap: scaleSize(6),
              }}>
              <CouponTipIcon size={scaleSize(16)} />
              <Text
                style={{
                  color: '#FF5B5B',
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(16),
                  fontWeight: '400',
                }}>
                写真实评价且满10字，返50元现金
              </Text>
            </View>

            <View
              style={{
                marginTop: scaleSize(14),
                borderRadius: scaleSize(16),
                backgroundColor: '#F5F5F5',
                minHeight: scaleSize(136),
                paddingHorizontal: scaleSize(14),
                paddingTop: scaleSize(12),
                paddingBottom: scaleSize(12),
              }}>
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  columnGap: scaleSize(8),
                  rowGap: scaleSize(8),
                }}>
                {REVIEW_TAGS.map((tag) => {
                  const selected = selectedTags.includes(tag);

                  return (
                    <Pressable
                      key={`content-tag-${tag}`}
                      onPress={() => {
                        setSelectedTags((current) => toggleTag(current, tag));
                        setContent((current) => appendTagToContent(current, tag));
                      }}
                      style={{
                        height: scaleSize(24),
                        borderRadius: 999,
                        paddingHorizontal: scaleSize(12),
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: '#FFFFFF',
                        borderWidth: 1,
                        borderColor: selected ? '#222222' : '#E9E9E9',
                      }}>
                      <Text
                        style={{
                          color: selected ? '#222222' : '#8C8C8C',
                          fontSize: scaleSize(12),
                          lineHeight: scaleSize(16),
                          fontWeight: '400',
                        }}>
                        {tag}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <TextInput
                multiline
                onChangeText={setContent}
                placeholder="请详细描述..."
                placeholderTextColor="#B8B8B8"
                style={{
                  minHeight: scaleSize(102),
                  marginTop: scaleSize(12),
                  color: '#555555',
                  fontSize: scaleSize(14),
                  lineHeight: scaleSize(20),
                  textAlignVertical: 'top',
                }}
                value={content}
              />
            </View>

            <View
              style={{
                marginTop: scaleSize(14),
                position: 'relative',
                borderRadius: scaleSize(16),
                backgroundColor: '#FFFFFF',
                paddingTop: scaleSize(14),
                // paddingHorizontal: scaleSize(14),
                paddingBottom: scaleSize(14),
              }}>
              {reviewImages.length === 0 ? (
                <View
                  style={{
                    position: 'absolute',
                    top: scaleSize(0),
                    left: scaleSize(60),
                    zIndex: 2,
                    height: scaleSize(22),
                    borderTopLeftRadius: 100,
                    borderTopRightRadius: 999,
                    borderBottomRightRadius: 999,
                    borderBottomLeftRadius: 0,
                    paddingHorizontal: scaleSize(10),
                    backgroundColor: '#FF5757',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <Text
                    style={{
                      color: '#FFFFFF',
                      fontSize: scaleSize(10),
                      lineHeight: scaleSize(14),
                      fontWeight: '500',
                    }}>
                    实物怎么样？
                  </Text>
                </View>
              ) : null}

              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  columnGap: scaleSize(8),
                  rowGap: scaleSize(8),
                }}>
              {reviewImages.map((asset) => (
                <View
                  key={asset.id}
                  style={{
                    width: scaleSize(94),
                    height: scaleSize(94),
                    borderRadius: scaleSize(14),
                    backgroundColor: '#F8F8F8',
                  }}>
                  <Image
                    source={{ uri: asset.uri }}
                    resizeMode="cover"
                    style={{
                      width: '100%',
                      height: '100%',
                      borderRadius: scaleSize(14),
                    }}
                  />
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setReviewImages((current) => current.filter((item) => item.id !== asset.id))}
                    style={{
                      position: 'absolute',
                      top: scaleSize(4),
                      right: scaleSize(4),
                      width: scaleSize(18),
                      height: scaleSize(18),
                      borderRadius: 999,
                      backgroundColor: 'rgba(255,255,255,0.92)',
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderWidth: 1,
                      borderColor: '#CFCFCF',
                    }}>
                    <Text
                      style={{
                        color: '#454545',
                        fontSize: scaleSize(12),
                        lineHeight: scaleSize(12),
                        fontWeight: '500',
                      }}>
                      －
                    </Text>
                  </Pressable>
                </View>
              ))}

              {reviewImages.length < REVIEW_IMAGE_LIMIT ? (
                <View
                  style={{
                    width: '100%',
                    flexDirection: 'row',
                    alignItems: 'center',
                  }}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void handlePickImages()}
                    style={{
                      width: scaleSize(92),
                      height: scaleSize(92),
                      borderTopLeftRadius: scaleSize(16),
                      borderTopRightRadius: scaleSize(16),
                      borderBottomRightRadius: scaleSize(16),
                      borderBottomLeftRadius: scaleSize(16),
                      backgroundColor: '#F5F5F5',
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
                  </Pressable>

                  <View
                    style={{
                      marginLeft: scaleSize(20),
                      flex: 1,
                    }}>
                    <Text
                      style={{
                        color: '#A0A0A0',
                        fontSize: scaleSize(12),
                        lineHeight: scaleSize(17),
                        fontWeight: '400',
                      }}>
                      上传图片/视频
                    </Text>
                    <Text
                      style={{
                        marginTop: scaleSize(4),
                        color: '#A0A0A0',
                        fontSize: scaleSize(12),
                        lineHeight: scaleSize(17),
                        fontWeight: '400',
                      }}>
                      能更有效帮助其他人哦～
                    </Text>
                  </View>
                </View>
              ) : null}
              </View>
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
                color: '#9D9D9D',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(18),
              }}>
                匿名评价
              </Text>
            <Text
              style={{
                marginLeft: scaleSize(6),
                color: '#7D7D7D',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(18),
              }}>
              ⓘ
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

        <View style={{ flex: 1, marginLeft: scaleSize(18), paddingTop: scaleSize(2) }}>
          <Text
            style={{
              color: '#2F2F2F',
              fontSize: scaleSize(15),
              lineHeight: scaleSize(21),
              fontWeight: '400',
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
              fontSize: scaleSize(20),
              lineHeight: scaleSize(24),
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
    <OrderSheetContainer
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      title="评价成功"
      bodyTopSpacing={scaleSize(28)}
      closeIconPlacement="topRight"
      titleAlign="center"
      titleHorizontalInset={20}
      contentStyle={{
        paddingTop: scaleSize(40),
        paddingHorizontal: scaleSize(20),
      }}>
      <Text
        style={{
          marginHorizontal: scaleSize(20),
          color: '#222222',
          fontSize: scaleSize(16),
          lineHeight: scaleSize(24),
          fontWeight: '400',
          textAlign: 'center',
          includeFontPadding: false,
        }}>
        注意查收短信或联系客服
      </Text>
      <Text
        style={{
          marginTop: scaleSize(20),
          marginHorizontal: scaleSize(20),
          color: '#222222',
          fontSize: scaleSize(12),
          lineHeight: scaleSize(12),
          fontWeight: '400',
          textAlign: 'center',
          includeFontPadding: false,
        }}>
        电话：{servicePhone}（工作日 9:00-18:00）
      </Text>
      <Text
        style={{
          marginTop: scaleSize(12),
          marginHorizontal: scaleSize(20),
          color: '#222222',
          fontSize: scaleSize(12),
          lineHeight: scaleSize(12),
          fontWeight: '400',
          textAlign: 'center',
          includeFontPadding: false,
        }}>
        邮箱：{DEFAULT_SERVICE_EMAIL}
      </Text>

      <OrderSheetButton
        label="我知道了"
        onPress={onClose}
        variant="outline"
        style={{ marginTop: scaleSize(40) }}
        textStyle={{ fontSize: scaleSize(16), lineHeight: scaleSize(16), fontWeight: '500' }}
      />
    </OrderSheetContainer>
  );
}

function CouponTipIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path
        d="M8.033 1.667C8.437 1.667 8.804 1.898 8.977 2.261L9.246 2.825C9.391 3.128 9.657 3.356 9.978 3.453L10.574 3.632C10.958 3.747 11.255 4.052 11.361 4.439L11.524 5.038C11.61 5.357 11.832 5.629 12.129 5.783L12.683 6.07C13.041 6.255 13.267 6.625 13.258 7.028L13.245 7.648C13.238 7.978 13.36 8.297 13.586 8.539L14.01 8.993C14.286 9.288 14.37 9.712 14.227 10.089L14.008 10.668C13.892 10.973 13.898 11.312 14.026 11.613L14.267 12.18C14.424 12.551 14.352 12.978 14.083 13.275L13.672 13.73C13.454 13.972 13.339 14.294 13.354 14.624L13.382 15.243H3.11C2.595 15.243 2.177 14.825 2.177 14.31V4.418C2.177 3.903 2.595 3.485 3.11 3.485H6.392C6.755 3.485 7.09 3.284 7.26 2.963L7.535 2.446C7.702 2.132 8.03 1.937 8.386 1.933L8.033 1.667Z"
        fill="#FF6B6B"
      />
      <Path d="M9.8 5.8L6.6 9M6.6 5.8H6.61M9.8 9H9.81" stroke="#FFF5F5" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
