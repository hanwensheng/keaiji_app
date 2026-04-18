import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import { MinePageShell } from '@/components/mine';
import { useDesignScale } from '@/hooks/use-design-scale';

const FAQ_SECTIONS = [
  {
    title: '一、机型与尺寸',
    questions: [
      '1. 支持哪些手机型号？',
      '2. 如何查看自己的手机型号？',
      '3. 型号选错了是否可以修改？',
      '4. 手机壳是否全包防摔、兼容无线充电？',
    ],
  },
  {
    title: '二、DIY设计相关',
    questions: [
      '1. 可以自己上传图片进行定制吗？',
      '2. 支持添加文字、贴纸等编辑功能吗？',
      '3. 图片模糊会影响印刷效果吗？',
      '4. 设计时有不能印刷的区域吗？',
      '5. 设计好的草稿会自动保存吗？',
      '6. 已保存的设计可以再次编辑吗？',
    ],
  },
  {
    title: '三、下单与支付',
    questions: [
      '1. 下单制作的完整流程是什么？',
      '2. 支持哪些支付方式？',
      '3. 支付成功后订单状态未更新怎么办？',
      '4. 支付失败或重复扣款如何处理？',
      '5. 可以申请开发票吗？',
    ],
  },
  {
    title: '四、生产与物流',
    questions: [
      '1. 下单后一般多久可以发货？',
      '2. 在哪里查看订单物流信息？',
      '3. 可以加急制作或加急发货吗？',
      '4. 快递一直未更新物流怎么办？',
    ],
  },
  {
    title: '五、收货与质量问题',
    questions: [
      '1. 实物颜色和设计图有差异正常吗？',
      '2. 收到的手机壳破损、印刷错误怎么办？',
      '3. 手机壳尺寸不符、无法安装怎么办？',
    ],
  },
  {
    title: '六、售后与退换',
    questions: [
      '1. 定制类商品支持七天无理由退换吗？',
      '2. 哪些情况可以申请售后、重做或退款？',
      '3. 退款申请通过后多久可以到账？',
    ],
  },
];

/**
 * 常见问题页。
 */
export function FaqScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();

  return (
    <MinePageShell title="常见问题" onBack={() => router.back()}>
      {FAQ_SECTIONS.map((section) => (
        <View
          key={section.title}
          style={{
            marginBottom: scaleSize(22),
          }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(17),
              lineHeight: scaleSize(24),
              fontWeight: '700',
            }}>
            {section.title}
          </Text>

          <View style={{ marginTop: scaleSize(10), gap: scaleSize(6) }}>
            {section.questions.map((question) => (
              <Text
                key={question}
                style={{
                  color: '#5B5B5B',
                  fontSize: scaleSize(14),
                  lineHeight: scaleSize(21),
                }}>
                {question}
              </Text>
            ))}
          </View>
        </View>
      ))}
    </MinePageShell>
  );
}
