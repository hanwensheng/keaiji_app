import { http } from '@/api/client';

export const appApi = {
  getVersion(platform: string) {
    return http.get(`/v1/app/version/${platform}`);
  },
};
