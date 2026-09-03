export type OrderTabKey = 'all' | 'pending-payment' | 'pending-shipment' | 'pending-receive' | 'completed';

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
  /** 下单时选定机型的裸板 GLB，用于详情动态叠加印刷图。 */
  showModelUri?: string;
  backgroundTextureUri?: string;
  backgroundLayerOpacity?: number;
  foregroundTextureUri?: string;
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
  /**
   * 创建订单时草稿的 updatedAt(设计版本戳)。
   * 复用同草稿待支付订单前必须校验:草稿在设计版本戳之后发生过变更
   * (重新设计/改规格等),旧待支付单即过期,必须新建订单并重新合成,
   * 避免把旧设计的印刷图当成当前设计支付。
   */
  designUpdatedAt?: string;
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
