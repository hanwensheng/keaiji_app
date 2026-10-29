import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { loadLegalMarkdown } from './legal-document-assets';
import { LegalDocumentScreen } from './service-agreement-screen';

// Metro assets are loaded through require in React Native.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const PRIVACY_POLICY_ASSET = require('@/assets/docs/隐私协议.md') as number;

const PRIVACY_POLICY_SECTIONS = [
  {
    title: '信息收集',
    content: '为完成账号登录、作品编辑、订单履约、售后服务和安全风控，我们会在必要范围内处理手机号、收货地址、订单信息、设备权限状态和你主动上传的图片内容。',
  },
  {
    title: '权限使用',
    content: '相机、相册和位置信息权限仅在你主动使用拍照上传、图片编辑、完善收货地址等功能时调用。你可以在系统设置中关闭相关权限。',
  },
  {
    title: '信息保护',
    content: '我们会采用合理的安全措施保护你的个人信息，并仅在实现产品功能、履行订单、处理售后或法律法规要求的范围内使用。',
  },
];

export function PrivacyPolicyScreen() {
  const router = useRouter();
  const [privacyPolicy, setPrivacyPolicy] = useState<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;

    void loadLegalMarkdown(PRIVACY_POLICY_ASSET)
      .then((content) => {
        if (!cancelled) {
          setPrivacyPolicy(content);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPrivacyPolicy('');
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <LegalDocumentScreen
      title="隐私政策"
      intro="刻爱记重视你的个人信息与隐私保护。以下内容说明我们如何处理与你使用服务相关的信息。"
      sections={PRIVACY_POLICY_SECTIONS}
      customContent={privacyPolicy}
      onBack={() => router.back()}
    />
  );
}
