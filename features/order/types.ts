export type OrderTabKey = 'all' | 'pending-payment' | 'pending-shipment' | 'pending-receive' | 'completed';

/** 各状态订单数量（「我的」页角标），键与订单 tab 一致。 */
export type OrderStatusCounts = Record<OrderTabKey, number>;

export type OrderStatus =
  | 'pending-payment'
  | 'pending-shipment'
  | 'pending-receive'
  | 'completed'
  | 'cancelled'
  | 'refunding'
  | 'refunded'
  | 'closed';

export type OrderAddressSnapshot = {
  id?: string;
  recipientName: string;
  phone: string;
  region: string;
  addressLine: string;
  isDefault?: boolean;
};

export type OrderCouponSnapshot = {
  id: string;
  title: string;
  amountLabel: string;
  subtitle: string;
  expiryText: string;
  discountAmount: number;
};

export type OrderProductSnapshot = {
  draftId?: string;
  brandId?: string;
  brandName?: string;
  modelId?: string;
  previewUri?: string;
  caseBackImageUri?: string;
  caseMaterialImageUri?: string;
  caseMaskImageUri?: string;
  caseModelGlbUri?: string;
  /** 下单时选中颜色的裸板 GLB（旧机型使用机型模型），用于详情动态叠加印刷图。 */
  showModelUri?: string;
  backgroundTextureUri?: string;
  backgroundLayerOpacity?: number;
  foregroundTextureUri?: string;
  /**
   * 下单时该机型的正常定位图(远端字段 modelCutterImg)。
   * 机型正常定位图快照，供管理端按机型和磁环规格完成工厂图合成；
   * 保留该字段以兼容历史订单和待支付订单快照。
   */
  caseKnifeImageUri?: string;
  /** 下单时该机型的带磁环定位图(远端字段 modelCutterRingImg)，供管理端合成。 */
  caseKnifeRingImageUri?: string;
  modelName: string;
  effectId?: string;
  effectLabel?: string;
  effectPrice?: number;
  materialLabel?: string;
  materialId?: string;
  isRing?: number;
  materialBasePrice?: number;
  materialRingPrice?: number;
  materialPrice?: number;
  unitSalePrice: number;
  unitOriginalPrice: number;
  /** 兼容历史订单缓存中的设计签名；新订单不依赖此字段。 */
  designSignature?: string;
};

export type OrderReview = {
  rating: number;
  tags: string[];
  content: string;
  anonymous: boolean;
  imageUris?: string[];
  createdAt: string;
};

export type OrderRecord = {
  remoteId?: string;
  /** 接口返回的商户 ID，用于区分订单所属渠道。 */
  merchantId?: string;
  orderId: string;
  orderNo: string;
  status: OrderStatus;
  quantity: number;
  product: OrderProductSnapshot;
  address?: OrderAddressSnapshot;
  coupon?: OrderCouponSnapshot;
  goodsAmount: number;
  shippingFee: number;
  couponDiscount: number;
  payableAmount: number;
  paymentMethod: 'wechat';
  paymentDeadlineAt?: string;
  refundDeadlineAt?: string;
  estimatedDeliveryText?: string;
  logisticsSummary?: string;
  logisticsDetail?: string;
  courier?: string;
  trackingNumber?: string;
  logisticsSigned?: boolean;
  createdAt: string;
  paidAt?: string;
  shippedAt?: string;
  completedAt?: string;
  updatedAt: string;
  addressUpdateNum?: number;
  review?: OrderReview;
};

/** 物流轨迹项（/v1/ordOrder/expressInfo 归一化结果）。 */
export type OrderExpressTrace = {
  /** 轨迹类目名，如「运输中」「已签收」，可能为空。 */
  statusText: string;
  /** 轨迹描述内容。 */
  content: string;
  /** 原始操作时间字符串，如 2026-07-06 20:34:00。 */
  operationTime: string;
};

export type CreateOrderInput = {
  sourceDraftId?: string;
  quantity: number;
  product: OrderProductSnapshot;
  address: OrderAddressSnapshot;
  coupon?: OrderCouponSnapshot;
};

export type SubmitOrderReviewInput = {
  rating: number;
  tags: string[];
  content: string;
  anonymous: boolean;
  imageAssets?: {
    uri: string;
    fileName?: string | null;
    mimeType?: string | null;
  }[];
};
