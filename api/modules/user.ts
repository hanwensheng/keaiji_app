import { http } from '@/api/client';
import type { ApiRequestConfig } from '@/api/types';
import { IS_WEB } from '@/utils/file-system';

import type {
  ApiId,
  ApiResult,
  AddressParseBeanAO,
  AppUserAddressBean,
  AppUserAddressBeanAO,
  AppUserAddressBeanVO,
  AppUserCutoutImgBean,
  AppUserCutoutImgBeanAO,
  AppUserCutoutImgBeanVO,
  AppUserDesignBean,
  AppUserDesignBeanAO,
  AppUserDesignBeanVO,
  AppUserFeedbackBean,
  AppUserMinBean,
  AppUserPhoneModelBean,
  AppUserRefundApplyBean,
} from './openapi-types';

/**
 * 用户基础资料接口。
 */
export const userApi = {
  update(payload: AppUserMinBean, config?: ApiRequestConfig) {
    return http.post<ApiResult>('/v1/appUser/update', payload, config);
  },
};

/**
 * 用户地址接口。
 */
export const userAddressApi = {
  deleteById(pkId: ApiId, config?: ApiRequestConfig) {
    return http.post<ApiResult>(`/v1/appUserAddress/deleteById/${pkId}`, undefined, config);
  },

  findAllBySearch(payload: AppUserAddressBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<AppUserAddressBeanVO[]>>(
      '/v1/appUserAddress/findAllBySearch',
      payload,
      config
    );
  },

  findById(pkId: ApiId, config?: ApiRequestConfig) {
    return http.get<ApiResult<AppUserAddressBean>>(`/v1/appUserAddress/findById/${pkId}`, config);
  },

  addressParse(payload: AddressParseBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<AppUserAddressBean>>('/v1/appUserAddress/addressParse', payload, config);
  },

  findPageBySearch(payload: AppUserAddressBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<AppUserAddressBeanVO[]>>(
      '/v1/appUserAddress/findPageBySearch',
      payload,
      config
    );
  },

  save(payload: AppUserAddressBean, config?: ApiRequestConfig) {
    return http.post<ApiResult>('/v1/appUserAddress/save', payload, config);
  },

  update(payload: AppUserAddressBean, config?: ApiRequestConfig) {
    return http.post<ApiResult>('/v1/appUserAddress/update', payload, config);
  },
};

/**
 * 我的设计接口。
 */
export const userDesignApi = {
  deleteById(pkId: ApiId, config?: ApiRequestConfig) {
    return http.post<ApiResult>(`/v1/appUserDesign/deleteById/${pkId}`, undefined, config);
  },

  findAllBySearch(payload: AppUserDesignBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<AppUserDesignBeanVO[]>>(
      '/v1/appUserDesign/findAllBySearch',
      payload,
      config
    );
  },

  findById(pkId: ApiId, config?: ApiRequestConfig) {
    return http.get<ApiResult<AppUserDesignBean>>(`/v1/appUserDesign/findById/${pkId}`, config);
  },

  findPageBySearch(payload: AppUserDesignBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<AppUserDesignBeanVO[]>>(
      '/v1/appUserDesign/findPageBySearch',
      payload,
      config
    );
  },
};

/**
 * 用户抠图记录接口。
 */
export const userCutoutApi = {
  deleteById(pkId: ApiId, config?: ApiRequestConfig) {
    return http.post<ApiResult>(`/v1/appUserCutoutImg/deleteById/${pkId}`, undefined, config);
  },

  findAllBySearch(payload: AppUserCutoutImgBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<AppUserCutoutImgBeanVO[]>>(
      '/v1/appUserCutoutImg/findAllBySearch',
      payload,
      config
    );
  },

  save(payload: AppUserCutoutImgBean, config?: ApiRequestConfig) {
    return http.post<ApiResult>('/v1/appUserCutoutImg/save', payload, config);
  },

  saveByFile(formData: FormData, config?: ApiRequestConfig) {
    return http.post<ApiResult>('/v1/appUserCutoutImg/saveByFile', formData, {
      ...config,
      headers: {
        ...(IS_WEB ? {} : { 'Content-Type': 'multipart/form-data' }),
        ...config?.headers,
      },
    });
  },
};

/**
 * 用户机型登记接口。
 */
export const userPhoneModelApi = {
  save(payload: AppUserPhoneModelBean, config?: ApiRequestConfig) {
    return http.post<ApiResult>('/v1/appUserPhoneModel/save', payload, config);
  },
};

/**
 * 用户退款申请接口。
 */
export const userRefundApplyApi = {
  save(payload: AppUserRefundApplyBean, config?: ApiRequestConfig) {
    return http.post<ApiResult>('/v1/appUserRefundApply/save', payload, config);
  },
};

/**
 * 用户反馈接口。
 */
export const userFeedbackApi = {
  save(payload: AppUserFeedbackBean, config?: ApiRequestConfig) {
    return http.post<ApiResult>('/v1/appUserFeedback/save', payload, config);
  },
};
