# 2026-04-18 订单链路实施留痕

## 1. 设计稿范围

本轮实现基于 `design/figma-exports/order/` 下整组订单设计稿，覆盖两段：

- `12.x` 订单确认链路
  - 订单确认
  - 优惠券选择
  - 收货地址选择 / 新增 / 编辑
  - 下单成功
- `13.x` 我的订单链路
  - 我的订单 tabs
  - 待付款 / 待发货 / 待收货 / 已完成
  - 订单详情展开 / 收起
  - 去支付 / 取消支付 / 申请退款 / 确认收货
  - 评价 / 评价成功

## 2. 复用策略

### 2.1 直接复用已有地址页

以下页面不重复造新页，直接复用 Mine 链路：

- `/mine-addresses`
- `/mine-address-create`
- `/mine-address-edit`

本轮只给地址管理页补了 `mode=select` 选择模式，用于订单确认页切换地址。

### 2.2 新增订单领域层

新增：

- `features/order/types.ts`
- `features/order/repository.ts`
- `features/order/use-orders.ts`

当前订单原型数据全部本地持久化，覆盖：

- 订单状态
- 地址快照
- 商品快照
- 优惠券快照
- 支付方式
- 退款倒计时
- 物流摘要
- 评价内容

### 2.3 新增订单组件层

新增：

- `components/order/order-icons.tsx`
- `components/order/order-ui.tsx`

沉淀的可复用模块包括：

- 顶部状态 tabs
- 订单商品卡片
- 地址摘要
- 支付方式行
- 优惠券卡片
- 详情时间线
- 星级评分
- 单选行

## 3. 新增页面与路由

新增 screen：

- `components/screens/order/order-confirm-screen.tsx`
- `components/screens/order/order-success-screen.tsx`
- `components/screens/order/my-orders-screen.tsx`
- `components/screens/order/order-detail-screen.tsx`
- `components/screens/order/order-review-screen.tsx`

新增 route：

- `app/order-confirm.tsx`
- `app/order-success.tsx`
- `app/mine-orders.tsx`
- `app/order-detail.tsx`
- `app/order-review.tsx`

## 4. 关键链路调整

### 4.1 从 DIY 到下单

首页工艺页点击“提交订单”后：

1. 先把当前草稿标记为 `ready`
2. 写回最新预览图摘要
3. 直接进入 `/order-confirm?draftId=...`

### 4.2 Mine 订单入口

`mine` 首页“我的订单”区域不再是 toast 占位，已接成真实跳转：

- 全部
- 待付款
- 待发货
- 待收货
- 已完成

### 4.3 当前原型状态流转

- 待付款 -> 去支付 -> 待发货
- 待付款 -> 取消订单 -> 已取消
- 待发货 -> 申请退款 -> 已关闭
- 待收货 -> 确认收货 -> 去评价
- 已完成 -> 评价成功

## 5. 当前原型说明

以下能力当前仍保持原型级：

- 微信支付为原型确认，不接真实支付 SDK
- 物流详情按钮目前保留 toast 占位
- 评价页图片/视频上传为占位交互
- 联系客服信息为设计稿演示文案

## 6. 校验

本轮完成后已执行：

- `npx tsc --noEmit`
- `npm run lint`

两项均通过。
