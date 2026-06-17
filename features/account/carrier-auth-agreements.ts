export type CarrierAuthAgreementKey = 'mobile' | 'unicom' | 'telecom';

export type CarrierAuthAgreement = {
  key: CarrierAuthAgreementKey;
  label: string;
  title: string;
  url: string;
};

export const CARRIER_AUTH_AGREEMENT_FALLBACK_LABEL = '《运营商认证服务条款》';

export const CARRIER_AUTH_AGREEMENTS: Record<CarrierAuthAgreementKey, CarrierAuthAgreement> = {
  mobile: {
    key: 'mobile',
    label: '《中国移动认证服务条款》',
    title: '中国移动认证服务条款',
    url: 'https://wap.cmpassport.com/resources/html/contract.html',
  },
  unicom: {
    key: 'unicom',
    label: '《联通统一认证服务条款》',
    title: '联通统一认证服务条款',
    url: 'https://msv6.wosms.cn/html/oauth/protocol2.html',
  },
  telecom: {
    key: 'telecom',
    label: '《天翼账号提供认证服务与隐私协议》',
    title: '天翼账号提供认证服务与隐私协议',
    url: 'https://e.189.cn/sdk/agreement/show.do?order=2&type=main&hidetop=true',
  },
};

export function getCarrierAuthAgreementFromName(name?: string | null) {
  const normalized = name?.trim().toLowerCase();

  if (!normalized) {
    return null;
  }

  if (
    normalized.includes('移动') ||
    normalized.includes('cmcc') ||
    normalized.includes('china mobile') ||
    normalized.includes('mobile')
  ) {
    return CARRIER_AUTH_AGREEMENTS.mobile;
  }

  if (
    normalized.includes('联通') ||
    normalized.includes('cucc') ||
    normalized.includes('china unicom') ||
    normalized.includes('unicom')
  ) {
    return CARRIER_AUTH_AGREEMENTS.unicom;
  }

  if (
    normalized.includes('电信') ||
    normalized.includes('ctcc') ||
    normalized.includes('china telecom') ||
    normalized.includes('telecom')
  ) {
    return CARRIER_AUTH_AGREEMENTS.telecom;
  }

  return null;
}
