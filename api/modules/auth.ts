import { http } from '@/api/client';
import type { ApiRequestConfig } from '@/api/types';

import type { ApiResult, LoginAO, LoginVO, OneClickAO, SecureImageUploadData, UploadAO } from './openapi-types';

type BindPhonePayload = Pick<LoginAO, 'openId' | 'phone' | 'smsCode'>;
type WechatAuthPayload = Pick<LoginAO, 'code'>;

/**
 * 登录、登出、账号绑定等认证相关接口。
 */
export const authApi = {
  bindPhone(payload: BindPhonePayload, config?: ApiRequestConfig) {
    return http.post<ApiResult<LoginVO>>('/bind/phone', payload, config);
  },

  bindWechat(payload: WechatAuthPayload, config?: ApiRequestConfig) {
    return http.post<ApiResult<void>>('/bind/wx', payload, config);
  },

  cancelUserOff(config?: ApiRequestConfig) {
    return http.get<ApiResult>('/cancel/userOff', config);
  },

  getUserInfo(config?: ApiRequestConfig) {
    return http.get<ApiResult<Record<string, unknown>>>('/getUserInfo', config);
  },

  health(config?: ApiRequestConfig) {
    return http.get<Record<string, unknown>>('/health', config);
  },

  logout(config?: ApiRequestConfig) {
    return http.get<ApiResult>('/logOut', config);
  },

  loginBySms(payload: LoginAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<LoginVO>>('/login/sms', payload, config);
  },

  loginByWechat(payload: WechatAuthPayload, config?: ApiRequestConfig) {
    return http.post<ApiResult<LoginVO>>('/login/wechat', payload, config);
  },

  oneClickLogin(payload: OneClickAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<LoginVO>>('/login/oneClickLogin', payload, config);
  },

  getSecureImageUploadUrl(payload: UploadAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<SecureImageUploadData>>('/secureImageUploadUrl', payload, config);
  },

  sendSmsCode(payload: LoginAO, config?: ApiRequestConfig) {
    return http.post<ApiResult>('/send/sms', payload, config);
  },

  userOff(config?: ApiRequestConfig) {
    return http.get<ApiResult>('/userOff', config);
  },
};
