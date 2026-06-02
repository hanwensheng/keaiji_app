import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { loadLegalMarkdown } from './legal-document-assets';
import { LegalDocumentScreen } from './service-agreement-screen';

const ACCOUNT_DELETION_AGREEMENT_SECTIONS = [
  {
    title: '注销后果',
    content: '账号注销后，你将无法继续使用该账号，也无法找回账号内与账号相关的内容或信息。',
  },
  {
    title: '注销条件',
    content: '账号不存在未决争议时，方可继续申请注销。注销期间如发生争议纠纷，我们有权终止注销流程。',
  },
  {
    title: '信息处理',
    content: '注销完成后，我们将按法律法规要求删除、匿名化或继续保存依法应当留存的信息。',
  },
];

// Metro assets are loaded through require in React Native.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const ACCOUNT_DELETION_AGREEMENT_ASSET = require('@/assets/docs/账户注销协议.md') as number;

export function AccountDeletionAgreementScreen() {
  const router = useRouter();
  const [agreement, setAgreement] = useState<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;

    void loadLegalMarkdown(ACCOUNT_DELETION_AGREEMENT_ASSET)
      .then((content) => {
        if (!cancelled) {
          setAgreement(content);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAgreement('');
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <LegalDocumentScreen
      title="账号注销协议"
      intro="注销账号前，请确认你已充分理解账号注销后的影响、注销条件和个人信息处理规则。"
      sections={ACCOUNT_DELETION_AGREEMENT_SECTIONS}
      customContent={agreement}
      onBack={() => router.back()}
    />
  );
}
