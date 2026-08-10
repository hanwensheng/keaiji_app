export type GeneralSetting = {
  aboutUs?: string;
  askedQuestions?: string;
  /** 订单关闭等待时间，单位：分钟。 */
  closeWaitTime?: number;
  serviceTerms?: string;
  servicePhone?: string;
  serviceWechat?: string;
};

export const DEFAULT_SERVICE_PHONE = '400-168-6171';
export const DEFAULT_SERVICE_EMAIL = 'keaiji-service@nailflower.com';
