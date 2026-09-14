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

let generalSettingRequest: Promise<GeneralSetting> | null = null;

/**
 * 读取系统配置（客服电话、协议文本、订单关闭时长等）。
 * 配置在 App 运行期间基本不变，因此命中内存缓存后不再请求；
 * 需要拉最新配置时显式传 `{ force: true }`。
 * 同时做在途请求合并：页面挂载与聚焦几乎同时触发时，后续调用复用同一个 Promise。
 */
export async function loadGeneralSetting(options?: { force?: boolean }) {
  if (!options?.force && cachedGeneralSetting) {
    return cachedGeneralSetting;
  }

  if (generalSettingRequest) {
    return generalSettingRequest;
  }

  generalSettingRequest = fetchGeneralSetting().finally(() => {
    generalSettingRequest = null;
  });

  return generalSettingRequest;
}

async function fetchGeneralSetting(): Promise<GeneralSetting> {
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
