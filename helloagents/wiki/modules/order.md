# 模块：订单与支付

## 入口文件

- `components/screens/order/order-confirm-screen.tsx`
- `components/screens/order/my-orders-screen.tsx`
- `components/screens/order/order-detail-screen.tsx`
- `components/screens/order/order-success-screen.tsx`
- `features/order/repository.ts`
- `features/order/use-orders.ts`
- `components/order/*`

## 订单确认

- 订单确认页从 `draftId` 读取本地 DIY 草稿，生成 `OrderProductSnapshot`。
- 点击立即支付时调用 `useOrders.createOrder`，实际仓库方法是 `createPaidOrder`。
- `createPaidOrder`：
  1. 忽略优惠券输入。
  2. 构建后端订单 payload。
  3. `ordOrder/save` 保存订单。
  4. `ordOrder/pay/{id}` 拉起微信支付。
  5. 轮询订单状态。
  6. 合并订单缓存。

## 支付和“我的设计”

- 只有支付成功或订单进入已履约状态后，订单关联草稿才进入“我的设计”。
- `pending-payment` 订单不进入“我的设计”。
- 支付取消时订单仍保持待付款。
- 支付成功后通常跳转订单成功页或我的订单待发货。

## 我的订单

- tab：
  - 全部
  - 待付款
  - 待发货
  - 待收货
  - 已完成
- 待发货排序：
  - 优先按 `paidAt` 倒序。
  - 没有 `paidAt` 时用 `updatedAt` 或 `createdAt`。
- 待付款支付 sheet：
  - 背景灰色。
  - 微信支付行白底。
  - 微信支付框不应有阴影。

## 退款

- 默认退款窗口：支付后 2 小时。
- 代码常量：
  - `features/order/repository.ts`：`ORDER_REFUND_WINDOW_HOURS = 2`
  - `my-orders-screen.tsx`：`PENDING_SHIPMENT_REFUND_WINDOW_MS = 2 * 60 * 60 * 1000`
- 待发货订单在退款窗口内展示申请退款入口和倒计时。
- 超过时间隐藏申请退款按钮。
- 退款原因弹窗：
  - 弹窗背景灰色。
  - 三条原因白底。
  - 关闭按钮位置和大小按设计稿实现。

## 物流/发货提示

- 订单提示文案优先取后端或物流接口相关字段：
  - `estimatedDeliveryText`
  - `logisticsSummary`
  - `logisticsDetail`
  - `courier`
  - `trackingNumber`

## 注意事项

- 不要在工艺页提交订单前把草稿标记为 ready。
- 如果支付接口没有返回微信支付参数，应提示失败，不进入成功态。
- 订单缓存要保留 `draftId`，远端订单刷新后通过本地缓存回填 `draftId`。

