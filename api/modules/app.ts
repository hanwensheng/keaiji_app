import { http } from '@/api/client';

/**
 * 与应用基础能力相关的接口集合。
 */
export const appApi = {
  /**
   * 获取指定平台的版本信息。
   */
  getVersion(platform: string) {
    return http.get(`/v1/app/version/${platform}`);
  },
};
