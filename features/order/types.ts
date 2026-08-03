export type OrderTabKey = 'all' | 'pending-payment' | 'pending-shipment' | 'pending-receive' | 'completed';

export type OrderStatus =
  | 'pending-payment'
  | 'pending-shipment'
  | 'pending-receive'
  | 'completed'
  | 'cancelled'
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
  /** 下单时导出的最终展示模型，已含当前 DIY 贴图。 */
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

export type CreateOrderInput = {
  sourceDraftId?: string;
  quantity: number;
  product: OrderProductSnapshot;
  address: OrderAddressSnapshot;
  coupon?: OrderCouponSnapshot;
  /** 已导出的本地 GLB 或复购订单已有的远端展示模型 URL。 */
  compiledShowModelUri?: string;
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
