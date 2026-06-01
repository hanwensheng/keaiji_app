# API 手册

## Catalog

定义文件：`api/modules/catalog.ts`，仓库映射：`features/catalog/repository.ts`。

- 品牌：`POST /v1/bizBrand/findAllBySearch`
  - 前端类型：`CatalogBrand`
  - 重要字段：`brandLogo` -> `logoUri`
  - 使用位置：首页设备匹配、选择机型品牌 tab、顶部草稿 tab、我的设计列表和详情 logo。
- 机型：`POST /v1/bizModel/findAllBySearch`
  - 重要字段映射到 `CatalogModel`：`caseBaseImageUri`、`caseBackImageUri`、`caseLineImageUri`、`caseMaskImageUri`、`caseModelGlbUri`。
- 呈现效果：`POST /v1/bizPrintEffect/findAllBySearch`、`GET /v1/bizPrintEffect/findById/{id}`
  - 映射为 `CatalogEffect`。
  - 包含 `effectModelGlbUri`、`previewImageUris`、`price`、`craftMode`。
- 手机壳材质：`POST /v1/bizPhoneCase/findAllBySearch`、`GET /v1/bizPhoneCase/findById/{id}`
  - 映射为 `CatalogMaterial`。
  - 价格拆分为 `casePrice` 和 `ringPrice`。
- 热门作品、贴纸、图片分类接口也在 `api/modules/catalog.ts`。

## User

定义文件：`api/modules/user.ts`。

- 地址：`/v1/appUserAddress/*`
- 抠图：
  - `POST /v1/appUserCutoutImg/saveByFile`
  - `POST /v1/appUserCutoutImg/findAllBySearch`
  - 当前规则：抠图模式必须拿到后端返回的抠图图片地址；接口失败或未返回图片时直接提示失败，不用原图兜底入稿。
- 缺少机型登记：`POST /v1/appUserPhoneModel/save`
- 退款申请：`POST /v1/appUserRefundApply/save`
- 反馈：`POST /v1/appUserFeedback/save`

## Order

定义文件：`api/modules/order.ts`，仓库：`features/order/repository.ts`。

- 创建订单：`POST /v1/ordOrder/save`
- 拉起支付：`POST /v1/ordOrder/pay/{id}`
- 查询列表：`POST /v1/ordOrder/findPageBySearch`
- 查询详情：`GET /v1/ordOrder/findById/{id}`
- 取消订单：`POST /v1/ordOrder/cancel/{id}`
- 确认收货：`POST /v1/ordOrder/confirmReceipt/{id}`
- 删除订单：`POST /v1/ordOrder/deleteById/{id}`
- 评价：`/v1/ordOrderReview/*`

## 支付状态规则

- `createPaidOrder` 先保存订单，再调用支付接口，再轮询订单状态。
- 支付成功后远端订单状态通常进入待发货，或带 `paidAt`。
- “我的设计”筛选使用 `isPaidDesignOrder`：
  - `paidAt` 存在，或状态为 `pending-shipment`、`pending-receive`、`completed`。
  - `pending-payment` 不算已支付，不进“我的设计”。

