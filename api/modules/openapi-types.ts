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

export type LoginVO = {
  accountType?: number;
  applyOpenId?: string;
  countryId?: number;
  deactApplyTime?: string;
  email?: string;
  gmtCreate?: string;
  gmtModified?: string;
  googleOpenId?: string;
  passportExpiration?: string;
  pendingDeact?: boolean;
  pkId?: number;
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
  platform?: number;
  qrCodeUrl?: string;
  title?: string;
  updateType?: number;
  versionCode?: string;
};

export type AppUserMinBean = {
  countryId?: number;
  passportExpiration?: string;
  userImg?: string;
  userName?: string;
};

export type AppUserAddressBean = {
  addressType?: string;
  city?: string;
  country?: number;
  detailAddress?: string;
  district?: string;
  isDefault?: string;
  province?: string;
};

export type AppUserAddressBeanAO = {
  pageNum?: number;
  pageSize?: number;
  userId?: ApiId;
};

export type AppUserAddressBeanVO = {
  addressType?: string;
  city?: string;
  country?: number;
  detailAddress?: string;
  district?: string;
  isDefault?: string;
  province?: string;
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
  userId?: number;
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
  pkId?: number;
  phoneBrand?: string;
  phoneModel?: string;
  userId?: number;
  userImg?: string;
  userName?: string;
};

export type AppUserRefundApplyBean = {
  orderId?: number;
  orderNo?: string;
  orderPrice?: number;
  refundReason?: string;
};

export type AppUserFeedbackBean = {
  contact?: string;
  feedback?: string;
  gmtCreate?: string;
  pkId?: number;
  userEmail?: string;
  userId?: number;
  userImg?: string;
  userName?: string;
};

export type AppUserDesignBean = {
  brandId?: number;
  brandName?: string;
  gmtCreate?: string;
  modelId?: number;
  modelName?: string;
  phoneCaseId?: number;
  phoneCaseName?: string;
  pkId?: number;
  printEffectId?: number;
  printEffectName?: string;
  printImg1?: string;
  printImg2?: string;
  showImg?: string;
  userEmail?: string;
  userId?: number;
  userImg?: string;
  userName?: string;
};

export type AppUserDesignBeanAO = {
  pageNum?: number;
  pageSize?: number;
  userId?: number;
};

export type AppUserDesignBeanVO = {
  brandId?: number;
  brandName?: string;
  gmtCreate?: string;
  modelId?: number;
  modelName?: string;
  phoneCaseId?: number;
  phoneCaseName?: string;
  pkId?: number;
  printEffectId?: number;
  printEffectName?: string;
  printImg1?: string;
  printImg2?: string;
  showImg?: string;
  userEmail?: string;
  userId?: number;
  userImg?: string;
  userName?: string;
};

export type SetGeneralSettingBean = {
  aboutUs?: string;
  askedQuestions?: string;
  gmtCreate?: string;
  pkId?: number;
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
  pkId?: number;
  sortNum?: number;
};

export type BizModelBeanAO = {
  brandId?: number;
  pageNum?: number;
  pageSize?: number;
};

export type BizModelBeanVO = {
  brandId?: number;
  brandName?: string;
  isRing?: number;
  isShow?: number;
  modelImg?: string;
  modelName?: string;
  pkId?: number;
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
  pictureTypeId?: number;
};

export type BizPictureBeanVO = {
  pictureImage?: string;
  pictureIntro?: string;
  pictureName?: string;
  pictureTypeId?: number;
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
  stickerTypeId?: number;
};

export type BizStickerBeanVO = {
  stickerImage?: string;
  stickerIntro?: string;
  stickerName?: string;
  stickerTypeId?: number;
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
  userId?: number;
};

export type OrdCouponBeanVO = {
  couponPrice?: number;
  couponType?: number;
  expirationTime?: string;
  inviteeId?: number;
  inviteeImg?: string;
  inviteeName?: string;
  useType?: number;
  userId?: number;
  userImg?: string;
  userName?: string;
};

export type OrdOrderBean = {
  address?: string;
  brandId?: number;
  brandName?: string;
  cancelTime?: string;
  closeTime?: string;
  couponId?: number;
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
  modelId?: number;
  modelName?: string;
  orderNo?: string;
  orderPrice?: number;
  orderSource?: number;
  orderStatus?: number;
  payCurrency?: string;
  payPrice?: number;
  payStatus?: number;
  payTime?: string;
  pkId?: number;
  phoneCaseId?: number;
  phoneCaseName?: string;
  phoneCasePrice?: number;
  printEffectId?: number;
  printEffectName?: string;
  printEffectPrice?: number;
  printImg?: string;
  printImg1?: string;
  printImg2?: string;
  recipient?: string;
  recipientPhone?: string;
  refundTime?: string;
  showImg?: string;
  trackingNumber?: string;
  userEmail?: string;
  userId?: number;
  userImg?: string;
  userName?: string;
};

export type OrdOrderBeanAO = {
  orderNo?: string;
  orderStatus?: number;
  pageNum?: number;
  pageSize?: number;
  userId?: number;
};

export type OrdOrderBeanVO = {
  address?: string;
  brandId?: number;
  brandName?: string;
  cancelTime?: string;
  closeTime?: string;
  couponId?: number;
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
  modelId?: number;
  modelName?: string;
  orderNo?: string;
  orderPrice?: number;
  orderSource?: number;
  orderStatus?: number;
  payCurrency?: string;
  payPrice?: number;
  payStatus?: number;
  payTime?: string;
  pkId?: number;
  phoneCaseId?: number;
  phoneCaseName?: string;
  phoneCasePrice?: number;
  printEffectId?: number;
  printEffectName?: string;
  printEffectPrice?: number;
  printImg?: string;
  printImg1?: string;
  printImg2?: string;
  recipient?: string;
  recipientPhone?: string;
  refundTime?: string;
  showImg?: string;
  trackingNumber?: string;
  userEmail?: string;
  userId?: number;
  userImg?: string;
  userName?: string;
};

export type OrdOrderReviewBean = {
  content?: string;
  gmtCreate?: string;
  gmtModified?: string;
  isAnonymous?: number;
  orderId?: number;
  pkId?: number;
  rating?: number;
  tag?: string;
  userId?: number;
  userImg?: string;
  userName?: string;
};

export type OrdOrderReviewBeanAO = {
  content?: string;
  isAnonymous?: number;
  orderId?: number;
  pageNum?: number;
  pageSize?: number;
  rating?: number;
  tag?: string;
  userId?: number;
  userName?: string;
};

export type OrdOrderReviewBeanVO = {
  content?: string;
  gmtCreate?: string;
  gmtModified?: string;
  isAnonymous?: number;
  orderId?: number;
  pkId?: number;
  rating?: number;
  tag?: string;
  userId?: number;
  userImg?: string;
  userName?: string;
};
