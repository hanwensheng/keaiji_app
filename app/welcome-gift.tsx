import { useRouter } from 'expo-router';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';

import { useDesignScale } from '@/hooks/use-design-scale';

const GIFT_HERO_IMAGE = require('../assets/images/welcome-gift-hero.png');

/**
 * 礼包页展示的权益说明文案。
 * 统一收口在数组中，便于后续接接口时整体替换。
 */
const GIFT_BENEFITS = [
  '新人专享 ¥50 优惠券，无使用门槛。',
  '可用于手机壳 DIY 创作下单，优惠在结算页自动抵扣。',
  '礼包仅首启触发一次，领取后可直接前往首页开始创作。',
];

/**
 * 礼包页展示的使用规则文案。
 */
const GIFT_RULES = [
  '每个新用户限领取 1 次。',
  '优惠券自领取当日 23:59:59 前有效。',
  '如订单发生退款，已使用优惠券不再退回。',
];

/**
 * 新人礼包详情页。
 * 承接首页弹窗点击“立即使用”后的页面展示与转化入口。
 */
export default function WelcomeGiftScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();

  /**
   * 跳转回首页，方便用户直接开始创作。
   */
  const handleStartCreate = () => {
    router.replace('/select-craft');
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: '#FFF7F8' }}
      contentContainerStyle={{
        paddingHorizontal: scaleSize(20),
        paddingTop: scaleSize(24),
        paddingBottom: scaleSize(36),
      }}>
      <View
        style={{
          borderRadius: scaleSize(20),
          backgroundColor: '#FFFFFF',
          paddingHorizontal: scaleSize(18),
          paddingTop: scaleSize(20),
          paddingBottom: scaleSize(24),
        }}>
        <Text
          style={{
            color: '#222222',
            fontSize: scaleSize(24),
            lineHeight: scaleSize(30),
            fontWeight: '700',
          }}>
          新人优惠礼包
        </Text>
        <Text
          style={{
            marginTop: scaleSize(8),
            color: '#777777',
            fontSize: scaleSize(13),
            lineHeight: scaleSize(20),
          }}>
          首页首启领取成功后可在这里查看权益和使用规则，当前先按静态礼包详情展示。
        </Text>

        <Image
          source={GIFT_HERO_IMAGE}
          resizeMode="contain"
          style={{
            alignSelf: 'center',
            width: scaleSize(262),
            height: scaleSize(183),
            marginTop: scaleSize(18),
          }}
        />

        <View
          style={{
            marginTop: scaleSize(10),
            borderRadius: scaleSize(10),
            borderWidth: 1,
            borderColor: '#FDDFDF',
            backgroundColor: '#FFF6F7',
            paddingHorizontal: scaleSize(18),
            paddingVertical: scaleSize(16),
            flexDirection: 'row',
            alignItems: 'center',
          }}>
          <View style={{ width: scaleSize(92), alignItems: 'flex-start' }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
              <Text
                style={{
                  color: '#FF0000',
                  fontSize: scaleSize(20),
                  lineHeight: scaleSize(24),
                  fontWeight: '700',
                }}>
                ¥
              </Text>
              <Text
                style={{
                  color: '#FF0000',
                  fontSize: scaleSize(42),
                  lineHeight: scaleSize(46),
                  fontWeight: '700',
                }}>
                50
              </Text>
            </View>

            <View
              style={{
                marginTop: scaleSize(6),
                borderRadius: scaleSize(999),
                borderWidth: 1,
                borderColor: '#FF5C68',
                paddingHorizontal: scaleSize(8),
                paddingVertical: scaleSize(2),
              }}>
              <Text
                style={{
                  color: '#FF5C68',
                  fontSize: scaleSize(11),
                  lineHeight: scaleSize(14),
                }}>
                新人券
              </Text>
            </View>
          </View>

          <View
            style={{
              width: 1,
              alignSelf: 'stretch',
              marginHorizontal: scaleSize(16),
              backgroundColor: '#FFC3CA',
            }}
          />

          <View style={{ flex: 1, alignItems: 'flex-start' }}>
            <Text
              style={{
                color: '#222222',
                fontSize: scaleSize(18),
                lineHeight: scaleSize(24),
                fontWeight: '700',
              }}>
              恭喜获得新人礼包
            </Text>
            <Text
              style={{
                marginTop: scaleSize(6),
                color: '#666666',
                fontSize: scaleSize(13),
                lineHeight: scaleSize(18),
              }}>
              无使用门槛，可直接用于下单抵扣
            </Text>
            <Text
              style={{
                marginTop: scaleSize(10),
                color: '#FF0000',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(18),
                fontWeight: '600',
              }}>
              今日 23:59:59 后过期
            </Text>
          </View>
        </View>

        <View
          style={{
            marginTop: scaleSize(22),
            borderRadius: scaleSize(16),
            backgroundColor: '#F7F7F7',
            padding: scaleSize(16),
          }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(15),
              lineHeight: scaleSize(20),
              fontWeight: '600',
            }}>
            礼包权益
          </Text>

          <View style={{ marginTop: scaleSize(10), gap: scaleSize(8) }}>
            {GIFT_BENEFITS.map((item) => (
              <Text
                key={item}
                style={{
                  color: '#666666',
                  fontSize: scaleSize(13),
                  lineHeight: scaleSize(20),
                }}>
                · {item}
              </Text>
            ))}
          </View>
        </View>

        <View
          style={{
            marginTop: scaleSize(16),
            borderRadius: scaleSize(16),
            backgroundColor: '#F7F7F7',
            padding: scaleSize(16),
          }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(15),
              lineHeight: scaleSize(20),
              fontWeight: '600',
            }}>
            使用规则
          </Text>

          <View style={{ marginTop: scaleSize(10), gap: scaleSize(8) }}>
            {GIFT_RULES.map((item) => (
              <Text
                key={item}
                style={{
                  color: '#666666',
                  fontSize: scaleSize(13),
                  lineHeight: scaleSize(20),
                }}>
                · {item}
              </Text>
            ))}
          </View>
        </View>

        <Pressable
          onPress={handleStartCreate}
          style={{
            marginTop: scaleSize(22),
            height: scaleSize(48),
            borderRadius: scaleSize(12),
            backgroundColor: '#222222',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text
            style={{
              color: '#FFFFFF',
              fontSize: scaleSize(14),
              lineHeight: scaleSize(18),
              fontWeight: '600',
            }}>
            去首页立即创作
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
