import { PRIVACY_POLICY_URL } from '@/constants/legal';

import { LegalWebView } from './legal-webview-screen';

export function PrivacyPolicyScreen() {
  return <LegalWebView title="隐私政策" url={PRIVACY_POLICY_URL} />;
}
