import { Linking } from 'react-native';

import { DEFAULT_SERVICE_PHONE } from './types';

function normalizeDialPhone(phone: string) {
  return phone.trim().replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');
}

/**
 * 调用系统拨号器联系客服电话。
 */
export async function callServicePhone(phone = DEFAULT_SERVICE_PHONE) {
  const normalizedPhone = normalizeDialPhone(phone);
  const unavailableMessage = `当前设备不支持拨打电话，请手动拨打 ${phone || DEFAULT_SERVICE_PHONE}`;

  if (!normalizedPhone) {
    throw new Error(unavailableMessage);
  }

  const phoneUrl = `tel:${normalizedPhone}`;

  try {
    const supported = await Linking.canOpenURL(phoneUrl);

    if (!supported) {
      throw new Error(unavailableMessage);
    }

    await Linking.openURL(phoneUrl);
  } catch (error) {
    if (error instanceof Error && error.message === unavailableMessage) {
      throw error;
    }

    throw new Error(unavailableMessage);
  }
}
