# 2026-04-27 接口联调实施留痕（登录 / 订单 / 地址 / 机型）

## 1. 本轮目标

基于最新 `接口文档.openapi.json`，将项目从“本地原型主导”推进到“一期核心链路接口优先”：

1. 登录链路切到真实短信登录
2. 订单链路切到真实接口（保留本地兜底）
3. 地址管理切到真实接口（保留本地兜底）
4. 机型选择从静态数据切到品牌/型号接口（保留静态兜底）

---

## 2. 登录链路联调

### 2.1 新增基础能力

新增文件：

- `api/result.ts`
- `api/auth-session.ts`

改动文件：

- `api/index.ts`
- `app/_layout.tsx`
- `api/modules/auth.ts`

说明：

- 增加 `ApiResult` 统一解包能力（业务 `status/msg/data`）
- 增加会话初始化，应用启动时恢复本地 token
- 登录模块类型补齐，保证短信登录返回结构可被消费

### 2.2 账号仓储改造

改动文件：

- `features/account/repository.ts`
- `features/account/use-account-profile.ts`

说明：

- 登录流程改为 `sendSms -> login/sms -> getUserInfo`
- token、refreshToken 统一写入并参与后续请求
- 账号加载逻辑改为“接口优先，本地兜底”
- 用户 ID 映射已优先兼容 `pkId`

### 2.3 页面入口切换

改动文件：

- `components/screens/mine/login-screen.tsx`
- `components/screens/mine/phone-login-screen.tsx`
- `components/screens/mine/login-code-screen.tsx`

说明：

- 登录页主入口改为手机号验证码登录
- 手机号页先调用短信发送接口，再进入验证码页
- 验证码页改为真实接口登录，不再走本地假数据

---

## 3. 订单链路联调

改动文件：

- `features/order/repository.ts`
- `features/order/types.ts`
- `features/order/use-orders.ts`

说明：

- 订单仓储改为“远端优先，本地兜底”
- 列表、创建、支付、取消、退款、评价接入真实接口
- 订单模型增加 `remoteId`，用于本地记录与远端主键对齐
- 一期按后端口径不接优惠券：创建订单请求不再传优惠券字段，支付金额按无券口径处理

---

## 4. 地址管理联调

改动文件：

- `features/account/repository.ts`

说明：

- 地址增删改查接入：
  - `findAllBySearch`
  - `save`
  - `update`
  - `deleteById`
- 登录后会同步远端地址到本地账号缓存
- 地址字段做了宽松映射，兼容后端字段命名差异：
  - `pkId/id/addressId`
  - `recipient/recipientName/receiver`
  - `recipientPhone/phone/receiverPhone`
- 网络异常或超时时，自动回退本地地址逻辑，保证页面可用

---

## 5. 机型目录联调

新增文件：

- `features/catalog/types.ts`
- `features/catalog/repository.ts`
- `features/catalog/index.ts`

改动文件：

- `components/screens/craft/select-device-model-screen.tsx`

说明：

- 新增 `features/catalog` 领域层承接品牌与型号接口
- 机型页从静态 `BRAND_OPTIONS` 切到异步加载：
  - 启动拉品牌
  - 切品牌拉型号
- 字段映射优先兼容 `pkId`，同时兼容 `brandId/modelId`
- 接口异常或空数据时回退静态品牌/机型，不影响主流程

---

## 6. 文档与口径同步

改动文件：

- `docs/plans/2026-04-23-api-integration-analysis.md`
- `docs/plans/2026-04-27-backend-api-contract-gap-list.md`

说明：

- 同步后端当日口径：
  - 业务主键统一 `pkId`
  - 所有业务实体都有 `gmtCreate/gmtModified`
  - 优惠券不在一期范围
- 缺口清单已改为“后端需要补齐的契约显式标注”，用于后端排期处理

---

## 7. 校验结果

本轮代码改动后已执行：

- `npx eslint`（针对本轮改动文件）
- `npx tsc --noEmit`

结果：

- 均通过

---

## 8. 当前阶段结论

截至 2026-04-27，本项目已完成一期核心联调骨架：

1. 登录可走真实短信链路
2. 订单可走真实接口并保留兜底
3. 地址管理可走真实接口并保留兜底
4. 机型选择可走品牌/型号接口并保留兜底

下一步建议继续接入：

1. 设计工艺（`bizPrintEffect`）
2. 手机壳材质（`bizPhoneCase`）
3. 再根据后端最新文档回填 `pkId/gmtCreate/gmtModified` 的显式类型定义

---

## 9. 2026-04-27 当日追加联调（登录门禁 + 微信登录/支付）

基于最新 `接口文档.openapi.json`（当日更新版）追加完成如下改动：

1. 登录门禁按场景落地：
   - 点击“立即下单”时，未登录直接跳转 `/mine-login`
   - 点击“我的”tab 时，未登录拦截并跳转 `/mine-login`
   - 缺失机型登记点击“立即提交”时，未登录直接跳转 `/mine-login`
   - DIY 抠图点击上传入口时，未登录直接跳转 `/mine-login`
2. 缺失机型登记接入真实保存接口：
   - `POST /v1/appUserPhoneModel/save`
   - 页面增加提交中状态与失败提示，不再直接本地跳成功页
3. 微信登录接入：
   - 引入 `expo-wechat`
   - 登录页微信按钮改为真实授权流程：拉起微信授权 -> 拿到 `code/openId` -> 调用 `POST /login/wechat` -> 落 token 与账号信息
4. 微信支付接入（一期兼容）：
   - 在订单支付调用 `POST /v1/ordOrder/pay/{id}` 后，若返回体包含微信支付参数，则拉起 `expo-wechat.pay`
   - 支付结果通过微信回调事件确认；取消/失败会回传页面提示，不再无条件当作支付成功
5. 配置与文档补齐：
   - `app.json` 增加 `expo-wechat` 插件与安卓混淆规则
   - `.env.example`、`README.md` 增加微信配置项与 Dev Client 说明
6. 去掉已接入接口的“本地模拟下一步”：
   - 订单创建/支付不再在接口失败或缺字段时本地强行推进为“待发货”
   - 统一改为真实支付成功后再刷新订单状态，未同步则提示用户去订单列表刷新

本次追加改动后已再次执行：

- `npx tsc --noEmit`
- `npm run lint`

结果：均通过。

---

## 10. 最新对照结论（基于当日最新 openapi）

以 `接口文档.openapi.json` 当日版本为准，当前共识别到 `63` 个接口 path。

当前状态分布：

1. 已进入业务联调调用：`19` 个
2. 未进入业务调用：`44` 个
3. 未进入业务调用中：
   - 已有 API 封装但业务未用：`29` 个
   - 连 API 封装都还没有：`15` 个

### 10.1 连 API 封装都还没有（15）

- `/v1/appUserDesign/deleteById/{pkId}`
- `/v1/appUserDesign/findAllBySearch`
- `/v1/appUserDesign/findById/{pkId}`
- `/v1/appUserDesign/findPageBySearch`
- `/v1/appUserFeedback/save`
- `/v1/bizPopularDesign/findById/{pkId}`
- `/v1/bizPopularDesign/findPageBySearch`
- `/v1/bizPopularDesignTag/deleteById/{pkId}`
- `/v1/bizPopularDesignTag/deleteByIds`
- `/v1/bizPopularDesignTag/findAllBySearch`
- `/v1/bizPopularDesignTag/findById/{pkId}`
- `/v1/bizPopularDesignTag/findPageBySearch`
- `/v1/bizPopularDesignTag/save`
- `/v1/bizPopularDesignTag/update`
- `/v1/setGeneralSetting/find`

### 10.2 已有 API 封装但业务未使用（29）

- 认证相关：`/bind/phone`、`/bind/wx`、`/cancel/userOff`、`/userOff`、`/health`、`/secureImageUploadUrl`
- 应用与用户：`/v1/app/version/{platform}`、`/v1/appUser/update`
- 地址补充查询：`/v1/appUserAddress/findById/{pkId}`、`/v1/appUserAddress/findPageBySearch`
- 抠图云端链路：`/v1/appUserCutoutImg/deleteById/{pkId}`、`/findAllBySearch`、`/save`、`/saveByFile`
- 工艺与素材：`/v1/bizPhoneCase/*`、`/v1/bizPicture/*`、`/v1/bizPictureType/*`、`/v1/bizPrintEffect/*`、`/v1/bizSticker/*`、`/v1/bizStickerType/*`
- 订单扩展：`/v1/ordCoupon/findPageBySearch`、`/v1/ordOrder/payNotify`、`/v1/ordOrderReview/findById/{pkId}`、`/v1/ordOrderReview/findPageBySearch`

### 10.3 一期执行口径（已落地）

- 已接入真实接口的流程，不再走本地模拟“下一步成功”。
- 订单创建/支付链路改为真实支付成功后再推进状态，不再本地强行置为“待发货”。
