import { ApiError, unwrapApiResult } from '@/api';
import { generalSettingApi } from '@/api/modules';
import type { SetGeneralSettingBean } from '@/api/modules/openapi-types';

import type { GeneralSetting } from './types';

let cachedGeneralSetting: GeneralSetting | null = null;

function readString(value: unknown) {
  if (typeof value !== 'string') {
    return undefined;
  }

  const normalized = value.trim();
  return normalized.length > 0 ? normalized : undefined;
}

function readPositiveInteger(value: unknown) {
  const parsed = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return undefined;
  }

  return Math.floor(parsed);
}

function mapGeneralSetting(input?: SetGeneralSettingBean | null): GeneralSetting {
  if (!input || typeof input !== 'object') {
    return {};
  }

  return {
    aboutUs: readString(input.aboutUs),
    askedQuestions: readString(input.askedQuestions),
    closeWaitTime: readPositiveInteger(input.closeWaitTime),
    serviceTerms: readString(input.serviceTerms),
    servicePhone: readString(input.servicePhone),
    serviceWechat: readString(input.serviceWechat),
  };
}

export function getCachedGeneralSetting() {
  return cachedGeneralSetting;
}

export async function loadGeneralSetting() {
  try {
    const result = await generalSettingApi.find();
    const payload = unwrapApiResult<SetGeneralSettingBean | undefined>(result, {
      allowEmpty: true,
      fallbackMessage: '获取系统配置失败。',
    });
    const mapped = mapGeneralSetting(payload ?? null);
    cachedGeneralSetting = mapped;
    return mapped;
  } catch (error) {
    if (error instanceof ApiError && (error.isNetworkError || error.isTimeout) && cachedGeneralSetting) {
      return cachedGeneralSetting;
    }

    throw error;
  }
}
