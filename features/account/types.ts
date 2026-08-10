/**
 * 收货地址实体。
 */
export type AccountAddress = {
  /** 地址 ID。 */
  id: string;
  /** 所在地区。 */
  region: string;
  /** 详细地址。 */
  addressLine: string;
  /** 收件人。 */
  recipientName: string;
  /** 联系手机号。 */
  phone: string;
  /** 地址贴贴板原文。 */
  clipboardText?: string;
  /** 是否为默认地址。 */
  isDefault: boolean;
};

/**
 * 地址表单输入。
 */
export type AccountAddressInput = {
  /** 所在地区。 */
  region: string;
  /** 详细地址。 */
  addressLine: string;
  /** 收件人。 */
  recipientName: string;
  /** 联系手机号。 */
  phone: string;
  /** 地址贴贴板原文。 */
  clipboardText?: string;
  /** 是否为默认地址。 */
  isDefault: boolean;
};

/**
 * 优惠券实体。
 */
export type AccountCoupon = {
  /** 优惠券 ID。 */
  id: string;
  /** 面额。 */
  amount: number;
  /** 面额前缀。 */
  amountPrefix?: string;
  /** 面额说明。 */
  amountLabel: string;
  /** 优惠券标题。 */
  title: string;
  /** 副标题。 */
  subtitle: string;
  /** 到期说明。 */
  expiryText: string;
};

/**
 * 邀请好友记录状态。
 */
export type AccountInviteRecordStatus = 'claimable' | 'pending-order' | 'claimed';

/**
 * 邀请好友记录。
 */
export type AccountInviteRecord = {
  /** 记录 ID。 */
  id: string;
  /** 好友昵称。 */
  nickname: string;
  /** 描述文案。 */
  description: string;
  /** 奖励金额。 */
  rewardAmount?: number;
  /** 当前状态。 */
  status: AccountInviteRecordStatus;
};

/**
 * 邀请好友原型数据。
 */
export type AccountInviteProgram = {
  /** 我的邀请码。 */
  inviteCode: string;
  /** 当前填写的朋友邀请码。 */
  submittedInviteCode: string;
  /** 已邀请人数。 */
  invitedCount: number;
  /** 已下单人数。 */
  orderedCount: number;
  /** 已获得服务津贴。 */
  earnedAllowance: number;
  /** 津贴页展示金额。 */
  withdrawableAllowance: number;
  /** 邀请记录。 */
  records: AccountInviteRecord[];
};

/**
 * “我的”板块原型数据。
 */
export type AccountProfile = {
  /** 当前是否已登录。 */
  isLoggedIn: boolean;
  /** 用户昵称。 */
  nickname: string;
  /** 用户头像。 */
  avatarUrl: string;
  /** 国家 ID（后端约定字段）。 */
  countryId: string;
  /** 用户 ID。 */
  userId: string;
  /** 当前手机号。 */
  phone: string;
  /** 最近一次登录方式，用于限制微信专属绑定流程。 */
  loginMethod: 'wechat' | 'sms' | 'one-tap' | 'unknown';
  /** 微信唯一标识，绑定手机号流程需要使用。 */
  wechatOpenId?: string;
  /** 新消息通知开关。 */
  notificationsEnabled: boolean;
  /** 个性化推荐开关。 */
  personalizedRecommendationEnabled: boolean;
  /** 是否已绑定微信。 */
  wechatBound: boolean;
  /** 地址列表。 */
  addresses: AccountAddress[];
  /** 优惠券列表。 */
  coupons: AccountCoupon[];
  /** 邀请好友原型数据。 */
  inviteProgram: AccountInviteProgram;
};
