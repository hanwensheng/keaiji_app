import { http } from '@/api/client';
import type { ApiRequestConfig } from '@/api/types';

import type {
  ApiId,
  ApiResult,
  OrdCouponBeanAO,
  OrdCouponBeanVO,
  OrdOrderBean,
  OrdOrderBeanAO,
  OrdOrderBeanVO,
  OrdOrderUpdateAO,
  OrdOrderReviewBean,
  OrdOrderReviewBeanAO,
  OrdOrderReviewBeanVO,
  WechatPayNotifyHeaders,
} from './openapi-types';

/**
 * 物流轨迹项（GET /v1/ordOrder/expressInfo/{pkId} 返回）。
 * 该接口暂未收录进 openapi 文档，字段与电商通用轨迹结构保持一致。
 */
export type OrdExpressTraceItem = {
  category?: number;
  categoryName?: string;
  operationRemark?: string;
  operationTime?: string;
  operationTitle?: string;
  operatorName?: string;
  state?: string;
  waybillCode?: string;
};

/**
 * 订单状态计数（GET /v1/ordOrder/countOrderStatus 返回）。
 * 该接口暂未收录进 openapi 文档：data 以 orderStatus 数字为 key，value 为对应状态的数量。
 */
export type OrdOrderStatusCountMap = Record<string, number | string>;

/**
 * 优惠券接口。
 */
export const couponApi = {
  findPageBySearch(payload: OrdCouponBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<OrdCouponBeanVO[]>>('/v1/ordCoupon/findPageBySearch', payload, config);
  },
};

/**
 * 订单接口。
 */
export const orderApi = {
  cancel(pkId: ApiId, config?: ApiRequestConfig) {
    return http.post<ApiResult>(`/v1/ordOrder/cancel/${pkId}`, undefined, config);
  },

  confirmReceipt(pkId: ApiId, config?: ApiRequestConfig) {
    return http.post<ApiResult>(`/v1/ordOrder/confirmReceipt/${pkId}`, undefined, config);
  },

  countOrderStatus(config?: ApiRequestConfig) {
    return http.get<ApiResult<OrdOrderStatusCountMap>>('/v1/ordOrder/countOrderStatus', config);
  },

  deleteById(pkId: ApiId, config?: ApiRequestConfig) {
    return http.post<ApiResult>(`/v1/ordOrder/deleteById/${pkId}`, undefined, config);
  },

  findById(pkId: ApiId, config?: ApiRequestConfig) {
    return http.get<ApiResult<OrdOrderBean>>(`/v1/ordOrder/findById/${pkId}`, config);
  },

  getExpressInfo(pkId: ApiId, config?: ApiRequestConfig) {
    return http.get<ApiResult<OrdExpressTraceItem[]>>(`/v1/ordOrder/expressInfo/${pkId}`, config);
  },

  findPageBySearch(payload: OrdOrderBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<OrdOrderBeanVO[]>>('/v1/ordOrder/findPageBySearch', payload, config);
  },

  pay(id: ApiId, config?: ApiRequestConfig) {
    return http.post<ApiResult>(`/v1/ordOrder/pay/${id}`, undefined, config);
  },

  refund(pkId: ApiId, config?: ApiRequestConfig) {
    return http.post<ApiResult>(`/v1/ordOrder/refund/${pkId}`, undefined, config);
  },

  payNotify(payload: string, headers: WechatPayNotifyHeaders, config?: ApiRequestConfig) {
    return http.post<Record<string, string>>('/v1/ordOrder/payNotify', payload, {
      ...config,
      headers: {
        'Wechatpay-Nonce': headers.nonce,
        'Wechatpay-Serial': headers.serial,
        'Wechatpay-Signature': headers.signature,
        'Wechatpay-Timestamp': headers.timestamp,
        ...config?.headers,
      },
    });
  },

  save(payload: OrdOrderBean, config?: ApiRequestConfig) {
    return http.post<ApiResult>('/v1/ordOrder/save', payload, config);
  },

  updateDeliveryInfo(payload: OrdOrderUpdateAO, config?: ApiRequestConfig) {
    return http.post<ApiResult>('/v1/ordOrder/updateDeliveryInfo', payload, config);
  },
};

/**
 * 订单评价接口。
 */
export const orderReviewApi = {
  findById(pkId: ApiId, config?: ApiRequestConfig) {
    return http.get<ApiResult<OrdOrderReviewBean>>(`/v1/ordOrderReview/findById/${pkId}`, config);
  },

  findPageBySearch(payload: OrdOrderReviewBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<OrdOrderReviewBeanVO[]>>(
      '/v1/ordOrderReview/findPageBySearch',
      payload,
      config
    );
  },

  save(payload: OrdOrderReviewBean, config?: ApiRequestConfig) {
    return http.post<ApiResult>('/v1/ordOrderReview/save', payload, config);
  },
};
