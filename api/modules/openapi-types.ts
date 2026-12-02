export type ApiId = string | number;

/**
 * 后端通用返回结构。
 */
export type ApiResult<T = unknown> = {
  code?: string | number;
  data?: T;
  msg?: string;
  status?: boolean;
};

/** DIY 编辑器远端字体查询条件。 */
export type BizFontBeanAO = Record<string, never>;

/** DIY 编辑器远端字体。 */
export type BizFontBeanVO = {
  fontFullName?: string;
  fontImg?: string;
  fontLink?: string;
  fontName?: string;
  gmtCreate?: string;
  gmtModified?: string;
  isSupportModify?: boolean | number | string;
  pkId?: ApiId;
  sortNum?: number | string;
};

export type SecureImageUploadData = {
  showUrl?: string[];
  uploadUrl?: string[];
};

export type AppVersionQuery = {
  deviceId?: string;
};

export type WechatPayNotifyHeaders = {
  nonce: string;
  serial: string;
  signature: string;
  timestamp: string;
};

export type LoginAO = {
  code?: string;
  openId?: string;
  password?: string;
  phone?: string;
  smsCode?: string;
  userImg?: string;
  username?: string;
};

export type OneClickAO = {
  accessToken: string;
};

export type LoginVO = {
  accountType?: number;
  applyOpenId?: string;
  countryId?: ApiId;
  deactApplyTime?: string;
  email?: string;
  gmtCreate?: string;
  gmtModified?: string;
  googleOpenId?: string;
  passportExpiration?: string;
  pendingDeact?: boolean;
  pkId?: ApiId;
  refreshToken?: string;
  status?: number;
  token?: string;
  userImg?: string;
  userName?: string;
  userPhone?: string;
  wechatOpenId?: string;
};

export type UploadAO = {
  contentType?: string[];
  objectName?: string[];
};

export type AppVersionVO = {
  content?: string;
  downloadUrl?: string;
  /** 1: iOS; 2: Android. 接口可能返回数字字符串。 */
  platform?: number | string;
  qrCodeUrl?: string;
  title?: string;
  /** 1: 可选更新; 2: 强制更新。 */
  updateType?: number | string;
  versionCode?: string;
};

export type AppUserMinBean = {
  countryId?: ApiId;
  passportExpiration?: string;
  userImg?: string;
  userName?: string;
};

export type AppUserFindVO = {
  consumeCount?: number | null;
  pkId?: ApiId;
  rechargeCount?: number | null;
  rechargeTime?: string | null;
  remainingCount?: number | null;
  userImg?: string;
  userName?: string;
};

export type AppUserAddressBean = {
  addressType?: string;
  city?: string;
  country?: ApiId;
  detailAddress?: string;
  district?: string;
  isDefault?: string;
  pkId?: ApiId;
  province?: string;
  userId?: ApiId;
};

export type AppUserAddressBeanAO = {
  pageNum?: number;
  pageSize?: number;
  userId?: ApiId;
};

export type AddressParseBeanAO = {
  addressText?: string;
};

export type AppUserAddressBeanVO = {
  addressType?: string;
  city?: string;
  country?: ApiId;
  detailAddress?: string;
  district?: string;
  isDefault?: string;
  pkId?: ApiId;
  province?: string;
  userId?: ApiId;
};

export type AppUserCutoutImgBean = {
  cutoutImg?: string;
  uploadImg?: string;
};

export type AppUserCutoutImgBeanAO = {
  cutoutImg?: string;
  pageNum?: number;
  pageSize?: number;
  uploadImg?: string;
  userId?: ApiId;
  userImg?: string;
  userName?: string;
};

export type AppUserCutoutImgBeanVO = {
  cutoutImg?: string;
  uploadImg?: string;
};

export type AppUserPhoneModelBean = {
  gmtCreate?: string;
  gmtModified?: string;
  isNotice?: number;
  pkId?: ApiId;
  phoneBrand?: string;
  phoneModel?: string;
  userId?: ApiId;
  userImg?: string;
  userName?: string;
};

export type AppUserRefundApplyBean = {
  orderId?: ApiId;
  orderNo?: string;
  orderPrice?: number;
  refundReason?: string;
};

export type AppUserFeedbackBean = {
  contact?: string;
  feedback?: string;
  gmtCreate?: string;
  pkId?: ApiId;
  userEmail?: string;
  userId?: ApiId;
  userImg?: string;
  userName?: string;
};

export type AppUserDesignBean = {
  brandId?: ApiId;
  brandName?: string;
  gmtCreate?: string;
  modelId?: ApiId;
  modelName?: string;
  phoneCaseId?: ApiId;
  phoneCaseName?: string;
  pkId?: ApiId;
  printEffectId?: ApiId;
  printEffectName?: string;
  printImg1?: string;
  printImg2?: string;
  showImg?: string;
  showModel?: string;
  userEmail?: string;
  userId?: ApiId;
  userImg?: string;
  userName?: string;
};

export type AppUserDesignBeanAO = {
  pageNum?: number;
  pageSize?: number;
  userId?: ApiId;
};

export type AppUserDesignBeanVO = {
  brandId?: ApiId;
  brandName?: string;
  gmtCreate?: string;
  modelId?: ApiId;
  modelName?: string;
  phoneCaseId?: ApiId;
  phoneCaseName?: string;
  pkId?: ApiId;
  printEffectId?: ApiId;
  printEffectName?: string;
  printImg1?: string;
  printImg2?: string;
  showImg?: string;
  showModel?: string;
  userEmail?: string;
  userId?: ApiId;
  userImg?: string;
  userName?: string;
};

export type SetGeneralSettingBean = {
  aboutUs?: string;
  askedQuestions?: string;
  closeWaitTime?: number | string;
  gmtCreate?: string;
  pkId?: ApiId;
  servicePhone?: string;
  serviceTerms?: string;
  serviceWechat?: string;
};

export type BizBrandBeanAO = {
  pageNum?: number;
  pageSize?: number;
};

export type BizBrandBeanVO = {
  brandLogo?: string;
  brandName?: string;
  pkId?: ApiId;
  sortNum?: number;
};

export type BizModelBeanAO = {
  brandId?: ApiId;
  pageNum?: number;
  pageSize?: number;
};

/** 机型颜色变体(modelImgList 项)，每个变体携带独立的底图/镜头图/3D 模型。 */
export type BizModelImgBeanVO = {
  gmtCreate?: string;
  gmtModified?: string;
  /** 变体颜色值(十六进制)，用于颜色轮播指示圆点。 */
  modelColor?: string;
  modelEditImg?: string;
  modelId?: ApiId;
  modelImg?: string;
  modelLink3d?: string;
  pkId?: ApiId;
  sortNum?: number;
};

export type BizModelBeanVO = {
  brandId?: ApiId;
  brandName?: string;
  /** 系统机型标识别名，多个值以逗号分隔。 */
  modelAlias?: string;
  isRing?: number;
  isShow?: number;
  modelDrawImg?: string;
  modelEditImg?: string;
  /** 带磁吸规格在 DIY 编辑与 3D 预览中展示的磁环线稿。 */
  modelRingImg?: string;
  /** 机型定位图(工厂印刷合成用)。 */
  modelCutterImg?: string;
  /** 机型带磁环定位图(工厂印刷合成用,仅带磁环前景)。 */
  modelCutterRingImg?: string;
  modelImg?: string;
  /** 机型颜色变体列表；非空时优先于顶层单图字段。 */
  modelImgList?: BizModelImgBeanVO[];
  modelLink3d?: string;
  modelName?: string;
  pkId?: ApiId;
  sortNum?: number;
};

export type BizPhoneCaseBean = {
  caseImg?: string;
  caseIntro?: string;
  caseLink3d?: string;
  caseName?: string;
  casePrice?: number;
  imgLinks?: string[];
  isShow?: number;
};

export type BizPhoneCaseBeanAO = {
  isShow?: number;
  pageNum?: number;
  pageSize?: number;
};

export type BizPhoneCaseBeanVO = {
  caseImg?: string;
  caseIntro?: string;
  caseLink3d?: string;
  caseName?: string;
  casePrice?: number;
  imgLinks?: string[];
  isShow?: number;
};

export type BizPictureBeanAO = {
  pageNum?: number;
  pageSize?: number;
  pictureTypeId?: ApiId;
};

export type BizPictureBeanVO = {
  pictureImage?: string;
  pictureIntro?: string;
  pictureName?: string;
  pictureTypeId?: ApiId;
  useNum?: number;
};

export type BizPictureTypeBeanAO = {
  pageNum?: number;
  pageSize?: number;
};

export type BizPictureTypeBeanVO = {
  num?: number;
  typeImg?: string;
  typeName?: string;
};

export type BizPopularDesignBeanAO = {
  pageNum?: number;
  pageSize?: number;
  tagId?: ApiId;
};

export type BizPopularDesignBeanVO = {
  backImg?: string;
  brandId?: ApiId;
  brandName?: string;
  frontImg?: string;
  gmtCreate?: string;
  gmtModified?: string;
  isShow?: number;
  modelId?: ApiId;
  modelLink3d?: string;
  modelName?: string;
  phoneCaseId?: ApiId;
  phoneCaseLink3d?: string;
  phoneCaseName?: string;
  pkId?: ApiId;
  printEffectId?: ApiId;
  printEffectName?: string;
  printImg1?: string;
  printImg2?: string;
  showImg?: string;
  tagId?: ApiId;
  tagName?: string;
};

export type BizPopularDesignBean = BizPopularDesignBeanVO;

export type BizPopularDesignTagBeanAO = {
  isShow?: number;
  pageNum?: number;
  pageSize?: number;
};

export type BizPopularDesignTagBeanVO = {
  gmtCreate?: string;
  gmtModified?: string;
  isShow?: number;
  pkId?: ApiId;
  tagName?: string;
};

export type BizPopularDesignTagBean = BizPopularDesignTagBeanVO;

export type BizPrintEffectBean = {
  effectImg?: string;
  effectIntro?: string;
  effectLink3d?: string;
  effectName?: string;
  effectPrice?: number;
  imgLinks?: string[];
  isShow?: number;
};

export type BizPrintEffectBeanAO = {
  isShow?: number;
  pageNum?: number;
  pageSize?: number;
};

export type BizPrintEffectBeanVO = {
  effectImg?: string;
  effectIntro?: string;
  effectLink3d?: string;
  effectName?: string;
  effectPrice?: number;
  imgLinks?: string[];
  isShow?: number;
};

export type BizStickerBeanAO = {
  pageNum?: number;
  pageSize?: number;
  stickerTypeId?: ApiId;
};

export type BizStickerBeanVO = {
  stickerImage?: string;
  stickerIntro?: string;
  stickerName?: string;
  stickerTypeId?: ApiId;
  useNum?: number;
};

export type BizStickerTypeBeanAO = {
  pageNum?: number;
  pageSize?: number;
};

export type BizStickerTypeBeanVO = {
  num?: number;
  typeImg?: string;
  typeName?: string;
};

export type OrdCouponBeanAO = {
  couponType?: number;
  pageNum?: number;
  pageSize?: number;
  useType?: number;
  userId?: ApiId;
};

export type OrdCouponBeanVO = {
  couponPrice?: number;
  couponType?: number;
  expirationTime?: string;
  inviteeId?: ApiId;
  inviteeImg?: string;
  inviteeName?: string;
  useType?: number;
  userId?: ApiId;
  userImg?: string;
  userName?: string;
};

export type OrdOrderBean = {
  /** 商户 ID。 */
  merchantId?: ApiId | null;
  address?: string;
  addressUpdateNum?: number;
  brandId: ApiId;
  brandName: string;
  cancelTime?: string;
  closeTime?: string;
  couponId?: ApiId;
  couponPrice?: number;
  couponType?: number;
  courier?: string;
  deliveryTime?: string;
  designPrice?: number;
  finishTime?: string;
  gmtCreate?: string;
  gmtModified?: string;
  isDelete?: number;
  isRing: number;
  isReview?: number;
  modelId: ApiId;
  modelName: string;
  orderNo?: string;
  orderPrice?: number;
  orderSource: number;
  orderStatus?: number;
  payCurrency?: string;
  payPrice?: number;
  payStatus?: number;
  payTime?: string;
  pkId?: ApiId;
  phoneCaseId: ApiId;
  phoneCaseName?: string;
  phoneCasePrice?: number;
  printEffectId: ApiId;
  printEffectName?: string;
  printEffectPrice?: number;
  printImg?: string;
  printImg1: string;
  printImg2?: string;
  recipient?: string;
  recipientPhone?: string;
  refundTime?: string;
  showImg: string;
  showModel?: string;
  trackingNumber?: string;
  userEmail?: string;
  userId?: ApiId;
  userImg?: string;
  userName?: string;
};

export type OrdOrderBeanAO = {
  orderNo?: string;
  orderStatus?: number;
  pageNum?: number;
  pageSize?: number;
  userId?: ApiId;
};

export type OrdOrderBeanVO = {
  /** 商户 ID。 */
  merchantId?: ApiId | null;
  address?: string;
  addressUpdateNum?: number;
  brandId?: ApiId;
  brandName?: string;
  cancelTime?: string;
  closeTime?: string;
  couponId?: ApiId;
  couponPrice?: number;
  couponType?: number;
  courier?: string;
  deliveryTime?: string;
  designPrice?: number;
  finishTime?: string;
  gmtCreate?: string;
  gmtModified?: string;
  isDelete?: number;
  isRing?: number;
  isReview?: number;
  modelId?: ApiId;
  modelName?: string;
  orderNo?: string;
  orderPrice?: number;
  orderSource?: number;
  orderStatus?: number;
  payCurrency?: string;
  payPrice?: number;
  payStatus?: number;
  payTime?: string;
  pkId?: ApiId;
  phoneCaseId?: ApiId;
  phoneCaseName?: string;
  phoneCasePrice?: number;
  printEffectId?: ApiId;
  printEffectName?: string;
  printEffectPrice?: number;
  printImg?: string;
  printImg1?: string;
  printImg2?: string;
  recipient?: string;
  recipientPhone?: string;
  refundTime?: string;
  showImg?: string;
  showModel?: string;
  trackingNumber?: string;
  userEmail?: string;
  userId?: ApiId;
  userImg?: string;
  userName?: string;
};

/**
 * 发货前修改订单收货快照。
 */
export type OrdOrderUpdateAO = {
  address?: string;
  pkId: ApiId;
  recipient?: string;
  recipientPhone?: string;
};

export type OrdOrderReviewBean = {
  content?: string;
  gmtCreate?: string;
  gmtModified?: string;
  isAnonymous?: number;
  orderId?: ApiId;
  pkId?: ApiId;
  rating?: number;
  tag?: string;
  userId?: ApiId;
  userImg?: string;
  userName?: string;
};

export type OrdOrderReviewBeanAO = {
  content?: string;
  isAnonymous?: number;
  orderId?: ApiId;
  pageNum?: number;
  pageSize?: number;
  rating?: number;
  tag?: string;
  userId?: ApiId;
  userName?: string;
};

export type OrdOrderReviewBeanVO = {
  content?: string;
  gmtCreate?: string;
  gmtModified?: string;
  isAnonymous?: number;
  orderId?: ApiId;
  pkId?: ApiId;
  rating?: number;
  tag?: string;
  userId?: ApiId;
  userImg?: string;
  userName?: string;
};

export type BizCutoutSetmenuBean = {
  gmtCreate?: string;
  gmtModified?: string;
  pkId?: ApiId;
  setmenuCount?: number;
  setmenuIcon?: string;
  setmenuName?: string;
  setmenuPrice?: number;
  setmenuTag?: string;
};

export type BizCutoutBean = {
  banner?: string;
  gmtCreate?: string;
  gmtModified?: string;
  pkId?: ApiId;
  rules?: string;
  setmenuList?: BizCutoutSetmenuBean[] | string;
};

export type BizCutoutOrderSaveAO = {
  orderSource: number;
  setmenuId: ApiId;
};

export type BizCutoutOrderFindPageAO = {
  pageNum: number;
  pageSize: number;
};

export type BizCutoutOrderBeanVO = {
  cancelTime?: string | null;
  closeTime?: string | null;
  finishTime?: string | null;
  gmtCreate?: string | null;
  gmtModified?: string | null;
  isDelete?: number | null;
  orderNo?: string | null;
  orderPrice?: number | null;
  orderStatus?: number | null;
  payPrice?: number | null;
  payStatus?: number | null;
  payTime?: string | null;
  pkId?: ApiId;
  setmenuCount?: number | null;
  setmenuId?: ApiId;
  setmenuName?: string | null;
  setmenuPrice?: number | null;
  userEmail?: string | null;
  userId?: ApiId;
  userImg?: string | null;
  userName?: string | null;
};
