import { http } from '@/api/client';
import type { ApiRequestConfig } from '@/api/types';

import type {
  ApiResult,
  AppVersionQuery,
  AppVersionVO,
  SetGeneralSettingBean,
} from './openapi-types';

/**
 * 与应用基础能力相关的接口集合。
 */
export const appApi = {
  /**
   * 获取指定平台的版本信息。
   */
  getVersion(platform: number | string, params?: AppVersionQuery, config?: ApiRequestConfig) {
    return http.get<ApiResult<AppVersionVO>>(`/v1/app/version/${platform}`, {
      ...config,
      params,
    });
  },
};

/**
 * 通用配置接口。
 */
export const generalSettingApi = {
  find(config?: ApiRequestConfig) {
    return http.get<ApiResult<SetGeneralSettingBean>>('/v1/setGeneralSetting/find', config);
  },
};
