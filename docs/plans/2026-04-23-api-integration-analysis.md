# 2026-04-23 接口接入分析

## 1. 背景

本轮已将 `接口文档.openapi.json` 中的接口按业务域整理到 `api/modules/`：

- `api/modules/auth.ts`
- `api/modules/user.ts`
- `api/modules/catalog.ts`
- `api/modules/order.ts`
- `api/modules/app.ts`
- `api/modules/openapi-types.ts`

当前项目的大部分页面链路已经具备完整 UI 和本地原型交互，但数据仍主要由本地仓储驱动：

- `features/account/use-account-profile.ts`
- `features/order/use-orders.ts`
- `features/diy-editor/repository.ts`

因此，这次分析的目标不是只看“接口有没有定义”，而是明确：

1. 这些接口在当前项目里分别应该接到哪里
2. 哪些接口可以直接替换本地原型
3. 哪些接口虽然有入口，但要先调整前端数据结构
4. 哪些接口更偏服务端或基础设施，不应由页面直接使用

---

## 2. 当前前端状态总览

### 2.1 账号域

账号相关状态统一由 `features/account/use-account-profile.ts` 对外暴露，当前仍由本地仓储提供：

- 登录 / 退出登录
- 修改手机号
- 微信绑定
- 地址增删改查
- 邀请好友
- 优惠券展示

主要消费页面：

- `components/screens/mine/login-screen.tsx`
- `components/screens/mine/phone-login-screen.tsx`
- `components/screens/mine/login-code-screen.tsx`
- `components/screens/mine/account-security-screen.tsx`
- `components/screens/mine/set-phone-verify-screen.tsx`
- `components/screens/mine/set-phone-screen.tsx`
- `components/screens/mine/address-management-screen.tsx`
- `components/screens/mine/address-form-screen.tsx`
- `components/screens/mine/invite-friends-screen.tsx`
- `components/screens/mine/coupons-screen.tsx`
- `components/screens/mine/settings-screen.tsx`
- `components/screens/mine/account-deletion-screen.tsx`

### 2.2 订单域

订单相关状态统一由 `features/order/use-orders.ts` 对外暴露，当前仍由本地仓储提供：

- 创建订单
- 支付
- 修改订单地址
- 取消订单
- 申请退款
- 确认收货
- 提交评价
- 删除订单

主要消费页面：

- `components/screens/order/order-confirm-screen.tsx`
- `components/screens/order/my-orders-screen.tsx`
- `components/screens/order/order-detail-screen.tsx`
- `components/screens/order/order-review-screen.tsx`

### 2.3 创作链路

创作链路当前分为三层：

1. 机型 / 效果 / 材质选择页
2. DIY 草稿与工作区
3. 编辑器图片 / 抠图 / 贴纸 / 图层工具面板

当前仍是“本地草稿 + 静态选项”主导：

- `components/screens/craft/select-device-model-screen.tsx`
- `components/screens/craft/select-effect-screen.tsx`
- `components/screens/craft/select-material-screen.tsx`
- `components/select/select-options.ts`
- `components/screens/craft/diy-editor-workspace.tsx`
- `components/screens/craft/diy-image-crop-screen.tsx`
- `features/diy-editor/repository.ts`
- `features/diy-editor/use-diy-editor.ts`

---

## 3. 可直接接入的接口

这类接口的特点是：当前页面入口和交互已经齐全，只是数据还在本地仓储里模拟。

### 3.1 登录处理

可直接对应当前登录和账号安全链路：

- `POST /login/sms`
- `POST /send/sms`
- `POST /login/wechat`
- `POST /bind/wx`
- `POST /bind/phone`
- `GET /getUserInfo`
- `GET /logOut`
- `GET /userOff`
- `GET /cancel/userOff`

建议接入位置：

- 页面层触发仍保留在现有页面
- 请求封装调用 `api/modules/auth.ts`
- 账号状态落回 `features/account/use-account-profile.ts`

直接对应页面：

- `components/screens/mine/login-screen.tsx`
- `components/screens/mine/phone-login-screen.tsx`
- `components/screens/mine/login-code-screen.tsx`
- `components/screens/mine/account-security-screen.tsx`
- `components/screens/mine/set-phone-verify-screen.tsx`
- `components/screens/mine/set-phone-screen.tsx`
- `components/screens/mine/settings-screen.tsx`
- `components/screens/mine/account-deletion-screen.tsx`

### 3.2 用户地址

当前地址管理已经具备完整增删改查 UI，可直接替换本地数据：

- `POST /v1/appUserAddress/findAllBySearch`
- `POST /v1/appUserAddress/findPageBySearch`
- `GET /v1/appUserAddress/findById/{pkId}`
- `POST /v1/appUserAddress/save`
- `POST /v1/appUserAddress/update`
- `POST /v1/appUserAddress/deleteById/{pkId}`

建议接入位置：

- `features/account/repository.ts`
- `features/account/use-account-profile.ts`

直接对应页面：

- `components/screens/mine/address-management-screen.tsx`
- `components/screens/mine/address-form-screen.tsx`
- `components/screens/order/order-confirm-screen.tsx`

### 3.3 订单

订单链路页面最完整，是最适合从本地原型切到真实接口的一组：

- `POST /v1/ordOrder/save`
- `POST /v1/ordOrder/findPageBySearch`
- `GET /v1/ordOrder/findById/{pkId}`
- `POST /v1/ordOrder/pay/{id}`
- `POST /v1/ordOrder/cancel/{pkId}`

建议接入位置：

- `features/order/repository.ts`
- `features/order/use-orders.ts`

直接对应页面：

- `components/screens/order/order-confirm-screen.tsx`
- `components/screens/order/my-orders-screen.tsx`
- `components/screens/order/order-detail-screen.tsx`

### 3.4 用户退款申请

退款入口当前已经存在，只是内部还是本地状态变更：

- `POST /v1/appUserRefundApply/save`

建议接入位置：

- `features/order/repository.ts`

直接对应页面：

- `components/screens/order/my-orders-screen.tsx`
- `components/screens/order/order-detail-screen.tsx`

### 3.5 订单评价

评价提交流程已经完整存在：

- `POST /v1/ordOrderReview/save`
- `POST /v1/ordOrderReview/findPageBySearch`
- `GET /v1/ordOrderReview/findById/{pkId}`

建议接入位置：

- `features/order/repository.ts`

直接对应页面：

- `components/screens/order/order-review-screen.tsx`
- `components/screens/order/order-detail-screen.tsx`

### 3.6 用户手机登记

“未找到手机型号”页已经有明确表单入口：

- `POST /v1/appUserPhoneModel/save`

直接对应页面：

- `components/screens/craft/missing-device-model-screen.tsx`

### 3.7 App 版本管理

关于页已经有“检查更新”按钮，目前只是弱提示：

- `GET /v1/app/version/{platform}`

直接对应页面：

- `components/screens/mine/about-screen.tsx`

---

## 4. 有入口，但接入前建议先调整前端模型的接口

### 4.1 品牌与品牌型号

当前机型选择页使用本地静态常量 `BRAND_OPTIONS`，后续可以替换为接口数据：

- `POST /v1/bizBrand/findAllBySearch`
- `POST /v1/bizModel/findAllBySearch`

当前落点：

- `components/screens/craft/select-device-model-screen.tsx`

建议：

- 先新增 `features/catalog` 或 `features/device-model` 领域层
- 不建议页面直接调用接口
- 先把“品牌列表”和“型号列表”的前端结构做统一映射后再替换

### 4.2 设计工艺

当前效果页仍使用本地静态 `EFFECT_OPTIONS`：

- `POST /v1/bizPrintEffect/findAllBySearch`
- `POST /v1/bizPrintEffect/findPageBySearch`
- `GET /v1/bizPrintEffect/findById/{pkId}`

当前落点：

- `components/screens/craft/select-effect-screen.tsx`
- `components/select/select-options.ts`

建议：

- 先统一后端 `effectId / effectName / effectImg / effectPrice`
- 再映射到当前草稿里的 `effectKey / effectLabel`
- `resolveCraftModeByEffectKey()` 也需要同步调整为基于真实工艺字段判断

### 4.3 手机壳材质

当前材质页使用本地静态 `MATERIAL_OPTIONS` 和本地二级规格 `MATERIAL_VARIANTS`：

- `POST /v1/bizPhoneCase/findAllBySearch`
- `GET /v1/bizPhoneCase/findById/{pkId}`

当前落点：

- `components/screens/craft/select-material-screen.tsx`
- `components/select/select-options.ts`

建议：

- 先确认“磁环 / 裸壳”这类规格是否由后端提供
- 如果后端暂不提供二级规格，前端需要保留一层本地规格映射

### 4.4 优惠券

后端最新口径：优惠券不在第一期范围，本期不接入优惠券接口。

涉及接口（本期不接）：

- `POST /v1/ordCoupon/findPageBySearch`

当前页面落点（继续本地原型）：

- `components/screens/mine/coupons-screen.tsx`
- `components/screens/order/order-confirm-screen.tsx`
- `features/account/repository.ts`

建议：

- 一期保持本地优惠券展示，不作为联调阻塞项
- 二期再统一优惠券状态模型并补接口映射

### 4.5 用户基础资料

接口只有一个：

- `POST /v1/appUser/update`

当前项目中已经有 Mine 展示，但尚无完整的个人资料编辑页，因此：

- 可以先用于登录后的用户资料同步
- 暂不建议立即深度接入
- 后续如果补“编辑头像 / 昵称”页，再把它作为正式写接口

---

## 5. 编辑器与素材域接口的建议落点

这部分不适合简单理解成“替换某一页”，更适合按能力接入。

### 5.1 编辑器图片与图片分类

接口：

- `POST /v1/bizPictureType/findAllBySearch`
- `POST /v1/bizPictureType/findPageBySearch`
- `POST /v1/bizPicture/findPageBySearch`

当前状态：

- 图片面板只有“从相册选择图片”
- 尚无“平台图库”入口

当前页面：

- `components/screens/craft/diy-editor-workspace.tsx`
- `components/diy-editor/panels/diy-editor-panels.tsx`

建议：

- 不替换相册链路
- 新增“云图库”或“官方图片库”入口
- 将接口能力沉到新的素材域仓储，而不是直接写在面板组件里

### 5.2 编辑器贴纸与贴纸分类

接口：

- `POST /v1/bizStickerType/findAllBySearch`
- `POST /v1/bizStickerType/findPageBySearch`
- `POST /v1/bizSticker/findPageBySearch`

当前状态：

- 贴纸面板仍使用本地 Emoji 预设
- 当前只是做了前端风格分组

当前页面：

- `components/diy-editor/panels/diy-editor-panels.tsx`
- `features/diy-editor/constants.ts`

建议：

- 后续用贴纸分类接口替换当前 `styleKey / styleLabel`
- 用贴纸分页接口替换本地预设列表
- 真正的贴纸资源建议统一走图片/SVG 资源，而不是长期停留在 emoji

### 5.3 用户抠图

接口：

- `POST /v1/appUserCutoutImg/saveByFile`
- `POST /v1/appUserCutoutImg/save`
- `POST /v1/appUserCutoutImg/findAllBySearch`
- `POST /v1/appUserCutoutImg/deleteById/{pkId}`

当前状态：

- 现有抠图链路已经完整，但仍是“本地模拟 AI 抠图”
- UI 结构已经具备“说明 -> 上传 -> 抠图库 -> 添加到画布”的流转

当前页面：

- `components/screens/craft/diy-editor-workspace.tsx`
- `components/screens/craft/diy-image-crop-screen.tsx`
- `features/diy-editor/use-diy-editor.ts`
- `features/diy-editor/repository.ts`

建议：

- 上传原图到后端抠图服务
- 后端回传抠图结果 URL
- 结果写入抠图库
- 用户再从图库中选择添加到画布

这是当前编辑器里最适合优先真实化的能力之一。

---

## 6. 当前项目里没有直接业务落点，或不应由页面直接调用的接口

### 6.1 微信支付回调

- `POST /v1/ordOrder/payNotify`

说明：

- 这是服务端回调接口
- 不应由 React Native 客户端直接发起
- 当前 `api/modules/order.ts` 中保留它，只是为了接口定义完整

### 6.2 获取加签上传地址

- `POST /secureImageUploadUrl`

说明：

- 这是对象存储上传前置能力
- 当前项目还没有把草稿图、原图、抠图图正式上传到云端
- 只有在需要接云端素材上传时才值得纳入正式链路

### 6.3 健康检查

- `GET /health`

说明：

- 更适合调试、自检、诊断页
- 不属于当前业务页面主流程

---

## 7. 当前缺失的后端能力

虽然 OpenAPI 已经覆盖了登录、地址、订单、工艺、材质等核心能力，但以下前端已存在页面的能力，接口文档里还没有明显对应项：

- 邀请好友数据查询
- 提交朋友邀请码
- 津贴领取与津贴流水
- 优惠券领取
- 用户资料详情页专用查询
- 真实物流详情
- 上传后的设计成图正式存档

因此，邀请好友与津贴页目前仍建议保留本地原型数据，不宜强行接现有接口。

---

## 8. 建议接入顺序

### 第一优先级

优先替换本地原型，但不需要大改 UI：

1. 登录处理
2. 用户地址
3. 订单
4. 退款申请
5. 订单评价
6. 缺失机型登记
7. App 版本检查

### 第二优先级

需要补一层领域映射或数据结构调整：

1. 品牌
2. 品牌型号
3. 设计工艺
4. 手机壳材质
5. 用户基础资料

### 第三优先级

适合在核心交易链路稳定后再做：

1. 用户抠图
2. 编辑器图片图库
3. 编辑器贴纸图库
4. 加签上传地址

### 暂不纳入客户端主流程

1. 微信支付回调
2. 健康检查
3. 优惠券（后端已确认不在第一期）

---

## 9. 建议的实施方式

为了避免把页面层重新写乱，建议按下面的顺序推进：

1. 先把 `features/account/repository.ts` 从本地存储改成“接口优先，本地兜底”
2. 再把 `features/order/repository.ts` 切到真实接口
3. 再抽一个 `features/catalog`，承接品牌、型号、工艺、材质、素材分类
4. 最后再处理编辑器内的抠图、图库、贴纸资源

这样可以保持：

- `components/screens/*` 页面层基本不动
- `useAccountProfile()` / `useOrders()` 对上层调用方式尽量不变
- 真实接口接入风险集中在领域层和仓储层

---

## 10. 结论

当前这份 OpenAPI 文档已经足够支撑项目从“高保真本地原型”进入“半真实业务链路”阶段。

最值得优先接入的并不是编辑器素材，而是：

- 登录
- 地址
- 订单
- 评价
- 退款

原因是这些链路当前页面结构最稳定、映射最直接、改造收益也最大。

而品牌、型号、工艺、材质、抠图、图库这些接口虽然也很重要，但更适合在领域层先做一轮结构收敛后再接，否则容易把当前已经整理好的页面和草稿模型重新打散。
