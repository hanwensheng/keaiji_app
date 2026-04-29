import { http } from '@/api/client';
import type { ApiRequestConfig } from '@/api/types';

import type {
  ApiId,
  ApiResult,
  AppUserDesignBean,
  AppUserDesignBeanAO,
  AppUserDesignBeanVO,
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
 * “我的设计”接口。
 */
export const appUserDesignApi = {
  findAllBySearch(payload: AppUserDesignBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<AppUserDesignBeanVO[]>>('/v1/appUserDesign/findAllBySearch', payload, config);
  },

  findPageBySearch(payload: AppUserDesignBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<AppUserDesignBeanVO[]>>('/v1/appUserDesign/findPageBySearch', payload, config);
  },

  findById(pkId: ApiId, config?: ApiRequestConfig) {
    return http.get<ApiResult<AppUserDesignBean>>(`/v1/appUserDesign/findById/${pkId}`, config);
  },

  deleteById(pkId: ApiId, config?: ApiRequestConfig) {
    return http.post<ApiResult>(`/v1/appUserDesign/deleteById/${pkId}`, undefined, config);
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
