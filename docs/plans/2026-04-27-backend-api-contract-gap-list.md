# 2026-04-27 后端接口契约确认与补充清单（一期）

## 1. 已确认口径（后端已答复）

- 所有业务实体主键统一为 `pkId`
- 所有业务实体都包含 `gmtCreate`、`gmtModified`
- 上述 3 个字段为必有字段，即使当前 OpenAPI 未标注
- 优惠券不在第一期范围内，本期不接入优惠券相关功能

---

## 2. 一期仍需补齐的 OpenAPI 契约

说明：以下不是要求后端新增业务字段，而是要求把真实已有字段和语义在 OpenAPI 里显式标注，避免联调歧义。

### 2.1 通用规范（适用于所有 VO / Bean）

- 在相关 schema 中显式标注：
  - `pkId`
  - `gmtCreate`
  - `gmtModified`
- 明确这 3 个字段的类型与格式：
  - `pkId`: `integer` 或 `string`（请固定一种）
  - `gmtCreate/gmtModified`: `date-time`（请注明时区口径）

### 2.2 `GET /getUserInfo`

当前问题：

- 仍返回通用 `Result`，`data` 未声明专用 VO

需要补充：

- 定义 `Result<UserInfoVO>`
- `UserInfoVO` 中显式标注主键字段（按后端口径应为 `pkId`）
- 补全常用字段的语义注释：`userName`、`userPhone`、`wechatOpenId`、`userImg`、`status`

### 2.3 地址接口（`/v1/appUserAddress/*`）

涉及：

- `findAllBySearch`
- `findPageBySearch`
- `findById/{pkId}`
- `save`
- `update`
- `deleteById/{pkId}`

当前问题：

- 文档中地址 VO/Bean 未清晰体现 `pkId/gmtCreate/gmtModified`
- 收货信息字段未统一命名

需要补充：

- 在地址请求与返回模型显式标注：
  - `pkId`
  - `recipient`（或明确等价字段名）
  - `recipientPhone`（或明确等价字段名）
  - `gmtCreate`
  - `gmtModified`
- 明确 `isDefault` 的枚举语义（如 `0/1`）

### 2.4 品牌与型号接口

涉及：

- `POST /v1/bizBrand/findAllBySearch`
- `POST /v1/bizModel/findAllBySearch`

当前问题：

- 列表 VO 未显式标注统一主键与时间字段

需要补充：

- `BizBrandBeanVO` 显式标注：`pkId/gmtCreate/gmtModified`
- `BizModelBeanVO` 显式标注：`pkId/gmtCreate/gmtModified`
- 确认 `bizModel.brandId` 的来源字段：是否对应品牌表 `pkId`

### 2.5 工艺与材质接口

涉及：

- `POST /v1/bizPrintEffect/findAllBySearch`
- `POST /v1/bizPhoneCase/findAllBySearch`

当前问题：

- 列表 VO 未显式标注统一主键与时间字段

需要补充：

- `BizPrintEffectBeanVO` 显式标注：`pkId/gmtCreate/gmtModified`
- `BizPhoneCaseBeanVO` 显式标注：`pkId/gmtCreate/gmtModified`

### 2.6 订单接口

涉及：

- `POST /v1/ordOrder/save`
- `POST /v1/ordOrder/findPageBySearch`
- `GET /v1/ordOrder/findById/{pkId}`
- `POST /v1/ordOrder/pay/{id}`
- `POST /v1/ordOrder/cancel/{pkId}`

当前问题：

- 订单 VO/Bean 未完整显式标注 `pkId/gmtCreate/gmtModified`
- 状态与时间字段语义不完整

需要补充：

- 在订单相关模型显式标注：
  - `pkId`
  - `gmtCreate`
  - `gmtModified`
- 明确 `orderStatus` 枚举值定义
- 明确订单关键时间字段语义（至少说明哪些时间点会返回）
- `pay/{id}` 与 `cancel/{pkId}` 的参数命名建议统一（都用 `pkId` 或都用 `id`）

### 2.7 订单评价接口

涉及：

- `POST /v1/ordOrderReview/save`
- `POST /v1/ordOrderReview/findPageBySearch`
- `GET /v1/ordOrderReview/findById/{pkId}`

当前问题：

- 评价 VO 未显式标注 `pkId/gmtCreate/gmtModified`
- `tag` 字段格式不明确

需要补充：

- `OrdOrderReviewBeanVO` 显式标注：`pkId/gmtCreate/gmtModified`
- 明确 `tag` 的传输格式（单值 / 逗号分隔 / JSON 数组）

---

## 3. 一期范围说明

- 一期不接优惠券能力：
  - `POST /v1/ordCoupon/findPageBySearch`
- 二期如恢复优惠券联调，再补该模块契约和字段注释。

---

## 4. 后端优先处理顺序（一期）

1. 所有业务 schema 显式补齐 `pkId/gmtCreate/gmtModified`
2. `getUserInfo` 改为明确 `Result<UserInfoVO>`
3. 地址模型补齐收件人、手机号及枚举说明
4. 品牌/型号/工艺/材质列表模型显式标注统一字段
5. 订单模型补齐状态与时间字段说明，统一路径参数命名
6. 订单评价模型补齐统一字段并明确 `tag` 格式
