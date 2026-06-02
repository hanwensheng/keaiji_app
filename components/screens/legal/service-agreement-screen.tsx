import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { MineCard, MinePageShell } from '@/components/mine';
import { loadGeneralSetting } from '@/features/general-setting';
import { useDesignScale } from '@/hooks/use-design-scale';

const SERVICE_AGREEMENT_SECTIONS = [
  {
    title: '服务说明',
    content: '壳爱记为用户提供手机壳定制、作品管理、订单提交与售后相关服务。使用本应用前，请确认你已充分理解页面提示、商品信息和订单规则。',
  },
  {
    title: '账号与安全',
    content: '你应妥善保管账号信息。因账号、验证码、设备管理不当造成的操作结果，由账号使用者自行承担。',
  },
  {
    title: '订单与售后',
    content: '定制商品会根据你提交的机型、工艺、材质和图片内容制作。订单支付、取消、退款、物流与评价规则以页面展示和实际订单状态为准。',
  },
];

export function ServiceAgreementScreen() {
  const router = useRouter();
  const [serviceTerms, setServiceTerms] = useState<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;

    void loadGeneralSetting()
      .then((setting) => {
        if (!cancelled) {
          setServiceTerms(setting.serviceTerms ?? '');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setServiceTerms('');
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <LegalDocumentScreen
      title="服务协议"
      intro="欢迎使用壳爱记。以下内容用于说明你在使用壳爱记服务时的基本权利、义务和服务规则。"
      sections={SERVICE_AGREEMENT_SECTIONS}
      customContent={serviceTerms}
      onBack={() => router.back()}
    />
  );
}

export function LegalDocumentScreen({
  title,
  intro,
  sections,
  customContent,
  onBack,
}: {
  title: string;
  intro: string;
  sections: { title: string; content: string }[];
  customContent?: string;
  onBack: () => void;
}) {
  const { scaleSize } = useDesignScale();
  const isLoadingCustomContent = customContent === undefined;

  return (
    <MinePageShell title={title} onBack={onBack} bodyPaddingTop={14}>
      <MineCard
        style={{
          paddingTop: scaleSize(16),
          paddingBottom: scaleSize(18),
        }}>
        {isLoadingCustomContent ? (
          <Text
            selectable
            style={{
              color: '#555555',
              fontSize: scaleSize(13),
              lineHeight: scaleSize(20),
            }}>
            加载中...
          </Text>
        ) : customContent ? (
          <LegalMarkdownText content={customContent} />
        ) : (
          <Text
            selectable
            style={{
              color: '#555555',
              fontSize: scaleSize(13),
              lineHeight: scaleSize(20),
            }}>
            {intro}
          </Text>
        )}

        {!isLoadingCustomContent && !customContent ? (
          <View style={{ marginTop: scaleSize(18), gap: scaleSize(16) }}>
            {sections.map((section) => (
              <View key={section.title}>
                <Text
                  selectable
                  style={{
                    color: '#222222',
                    fontSize: scaleSize(14),
                    lineHeight: scaleSize(20),
                    fontWeight: '500',
                  }}>
                  {section.title}
                </Text>
                <Text
                  selectable
                  style={{
                    marginTop: scaleSize(6),
                    color: '#777777',
                    fontSize: scaleSize(13),
                    lineHeight: scaleSize(20),
                  }}>
                  {section.content}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </MineCard>
    </MinePageShell>
  );
}

function LegalMarkdownText({ content }: { content: string }) {
  const { scaleSize } = useDesignScale();
  const blocks = content
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <View style={{ gap: scaleSize(10) }}>
      {blocks.map((line, index) => {
        const headingMatch = /^(#{1,6})\s*(.+)$/.exec(line);
        const isTopHeading = Boolean(headingMatch && headingMatch[1].length === 1);
        const isHeading =
          Boolean(headingMatch) ||
          /^([一二三四五六七八九十]+、|\([一二三四五六七八九十]+\)|附件[:：]|目录$)/.test(line);
        const text = headingMatch?.[2] ?? line;

        return (
          <Text
            key={`${index}-${text}`}
            selectable
            style={{
              color: isHeading ? '#222222' : '#555555',
              fontSize: scaleSize(isTopHeading ? 18 : isHeading ? 15 : 13),
              lineHeight: scaleSize(isTopHeading ? 25 : isHeading ? 22 : 20),
              fontWeight: isHeading ? '600' : '400',
            }}>
            {text}
          </Text>
        );
      })}
    </View>
  );
}
