import { useCallback, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { unwrapApiResult } from '@/api';
import { userPhoneModelApi } from '@/api/modules';
import { AlignedTextInput } from '@/components/ui/aligned-text-input';
import { useBottomSafeSpacing } from '@/hooks/use-bottom-safe-spacing';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useRequireLogin } from '@/hooks/use-require-login';
import { useSafeRouterBack } from '@/hooks/use-safe-router-back';
import { useTransientToast } from '@/hooks/use-transient-toast';
import { pickFirstParam } from '@/utils/route-params';

const DESCRIPTION_TEXT =
  '新款手机上市后，我们会第一时间在刻爱记上架供您选购。如需补充已上市机型，欢迎您填写对应机型；我们收到反馈后会尽快新增，敬请关注。';

const FIELD_MAX_LENGTH = 20;
const INPUT_LINE_HEIGHT = 20;

type InputCardProps = {
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (text: string) => void;
  scaleSize: (value: number) => number;
  maxLength: number;
};

function normalizeInputValue(value: string, maxLength: number) {
  return value.replace(/[\r\n]+/g, '').slice(0, maxLength);
}

/**
 * 缺少机型登记表单中的输入卡片。
 */
function InputCard({ label, placeholder, value, onChangeText, scaleSize, maxLength }: InputCardProps) {
  const minimumInputHeight = scaleSize(INPUT_LINE_HEIGHT);
  // 测量层只负责撑开多行高度。Android 部分机型会把透明占位文字的
  // 抗锯齿边缘合成出来，因此空值时不能与原生 placeholder 重复绘制。
  const measuredText = value || ' ';

  return (
    <View
      style={{
        width: '100%',
        minHeight: scaleSize(60),
        backgroundColor: '#FFFFFF',
        borderRadius: scaleSize(12),
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: scaleSize(20),
        paddingVertical: scaleSize(16),
      }}>
      <Text
        style={{
          color: '#222222',
          fontSize: scaleSize(14),
          fontWeight: '400',
          includeFontPadding: false,
        }}>
        {label}
      </Text>

      <View
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: minimumInputHeight,
          marginLeft: scaleSize(12),
          justifyContent: 'center',
        }}>
        <Text
          accessible={false}
          style={{
            width: '100%',
            minHeight: minimumInputHeight,
            opacity: 0,
            fontSize: scaleSize(12),
            lineHeight: minimumInputHeight,
            textAlign: 'right',
            includeFontPadding: false,
          }}>
          {measuredText}
        </Text>

        <AlignedTextInput
          value={value}
          onChangeText={(nextValue) => {
            onChangeText(normalizeInputValue(nextValue, maxLength));
          }}
          maxLength={maxLength}
          multiline
          scrollEnabled={false}
          textAlignVertical="center"
          placeholder={placeholder}
          placeholderTextColor="#999999"
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            paddingHorizontal: 0,
            paddingVertical: 0,
            textAlign: 'right',
            color: '#222222',
            fontSize: scaleSize(12),
            lineHeight: minimumInputHeight,
            includeFontPadding: false,
          }}
        />
      </View>
    </View>
  );
}

/**
 * 缺少机型登记页面。
 */
export function MissingDeviceModelScreen() {
  const router = useRouter();
  const safeBack = useSafeRouterBack('/home');
  const params = useLocalSearchParams<{
    brand?: string | string[];
    model?: string | string[];
  }>();
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
  const bottomSafeSpacing = useBottomSafeSpacing({ minimum: scaleSize(24) });
  const requireLogin = useRequireLogin();
  const { showToast } = useTransientToast();
  const [brand, setBrand] = useState(() =>
    normalizeInputValue(pickFirstParam(params.brand)?.trim() ?? '', FIELD_MAX_LENGTH)
  );
  const [model, setModel] = useState(() =>
    normalizeInputValue(pickFirstParam(params.model)?.trim() ?? '', FIELD_MAX_LENGTH)
  );
  const [submitting, setSubmitting] = useState(false);
  const canSubmit = brand.trim().length > 0 && model.trim().length > 0 && !submitting;

  const handleSubmit = useCallback(async () => {
    const nextBrand = brand.trim();
    const nextModel = model.trim();

    const returnTo = `/missing-device-model?brand=${encodeURIComponent(nextBrand)}&model=${encodeURIComponent(nextModel)}`;

    if (!requireLogin(returnTo)) {
      return;
    }

    if (!nextBrand) {
      showToast('请输入手机品牌');
      return;
    }

    if (!nextModel) {
      showToast('请输入手机型号');
      return;
    }

    if (nextBrand.length > FIELD_MAX_LENGTH) {
      showToast(`手机品牌最多输入${FIELD_MAX_LENGTH}个字`);
      return;
    }

    if (nextModel.length > FIELD_MAX_LENGTH) {
      showToast(`手机型号最多输入${FIELD_MAX_LENGTH}个字`);
      return;
    }

    try {
      setSubmitting(true);
      const result = await userPhoneModelApi.save({
        isNotice: 1,
        phoneBrand: nextBrand,
        phoneModel: nextModel,
      });

      unwrapApiResult(result, {
        allowEmpty: true,
        fallbackMessage: '提交失败，请稍后重试。',
      });

      router.push('/missing-device-model-success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '提交失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }, [brand, model, requireLogin, router, showToast]);

  return (
    <>
      <View
        style={{
          flex: 1,
          backgroundColor: '#F7F7F7',
          paddingTop: insets.top,
        }}>
        <View
          style={{
            height: scaleSize(44),
            flexDirection: 'row',
            alignItems: 'center',
            paddingLeft: scaleSize(12),
            paddingRight: scaleSize(16),
          }}>
          <Pressable
            accessibilityRole="button"
            onPress={safeBack}
            style={{
              width: scaleSize(24),
              height: scaleSize(24),
              alignItems: 'center',
              justifyContent: 'center',
              marginRight: scaleSize(2),
            }}>
            <Svg width={scaleSize(24)} height={scaleSize(24)} viewBox="0 0 24 24" fill="none">
              <Path
                d="M15 4L7 12L15 20"
                stroke="#222222"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </Pressable>

          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(16),
              fontWeight: '500',
            }}>
            缺少手机型号登记
          </Text>
        </View>

        <View
          style={{
            flex: 1,
            paddingHorizontal: scaleSize(20),
            paddingTop: scaleSize(28),
            paddingBottom: bottomSafeSpacing,
          }}>
          <InputCard
            label="您的手机品牌："
            placeholder="请输入"
            value={brand}
            onChangeText={setBrand}
            maxLength={FIELD_MAX_LENGTH}
            scaleSize={scaleSize}
          />

          <View style={{ height: scaleSize(12) }} />

          <InputCard
            label="您的手机型号："
            placeholder="请输入"
            value={model}
            maxLength={FIELD_MAX_LENGTH}
            onChangeText={setModel}
            scaleSize={scaleSize}
          />

          <Text
            style={{
              marginTop: scaleSize(20),
              color: '#999999',
              fontSize: scaleSize(12),
              fontWeight: '400',
            }}>
            {DESCRIPTION_TEXT}
          </Text>

          <Pressable
            disabled={!canSubmit}
            onPress={() => {
              void handleSubmit();
            }}
            style={{
              width: '100%',
              minHeight: scaleSize(50),
              marginTop: scaleSize(42),
              borderRadius: 999,
              backgroundColor: canSubmit ? '#222222' : '#D9D9D9',
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: scaleSize(16),
              paddingVertical: scaleSize(12),
              opacity: canSubmit ? 1 : 0.9,
            }}>
            <Text
              style={{
                color: '#FFFFFF',
                fontSize: scaleSize(16),
                fontWeight: '500',
              }}>
              {submitting ? '提交中...' : '立即提交'}
            </Text>
          </Pressable>
        </View>
      </View>
    </>
  );
}
