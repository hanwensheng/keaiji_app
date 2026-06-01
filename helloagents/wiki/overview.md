# 项目概览

## 产品范围

本项目是“可爱机”手机壳 DIY App。核心路径是：

1. 首页识别或选择手机型号。
2. 选择呈现效果。
3. 选择手机壳材质。
4. 进入 DIY 编辑器添加图片、抠图、文字、贴纸。
5. 提交设计保存当前设计状态并返回工艺页。
6. 工艺页提交订单，订单确认页拉起微信支付。
7. 支付成功后，订单关联草稿才出现在“我的设计”。

## 模块索引

- `wiki/latest-state.md`：一页式最新状态交接文档，其他 AI 接手时优先读取。
- `wiki/modules/home.md`：首页、启动弹窗、机型识别、我的设计入口。
- `wiki/modules/diy-editor.md`：DIY 编辑器、图片裁剪、抠图、导出和提交设计。
- `wiki/modules/craft-selection.md`：选择呈现效果、选择材质、工艺页三步链路。
- `wiki/modules/order.md`：订单确认、支付、我的订单、退款。
- `wiki/modules/preview-3d.md`：设计预览和 3D 手机壳渲染。
- `wiki/modules/account.md`：登录、地址、我的页及邀请好友入口状态。

## 当前关键业务规则

- “提交设计”不是“下单”。编辑器提交只保存当前设计并返回上一页。
- “我的设计”不是草稿列表。只有订单支付成功或进入待发货/待收货/已完成状态后，订单关联草稿才展示。
- 未支付订单不应让设计进入“我的设计”。
- 品牌 logo 必须使用品牌接口返回字段：`/v1/bizBrand/findAllBySearch` 的 `brandLogo`。
- 弹窗/Sheet 必须互斥；路由跳转前清掉上一页弹窗，避免叠层。
- 效果未选择时，不能进入材质选择，提示“请先选择呈现效果”。

## 路由总览

- 首页 tab：`app/(tabs)/home.tsx` -> `SelectCraftScreen`
- 热门：`app/(tabs)/hot.tsx`
- 我的：`app/(tabs)/mine.tsx`
- 选择机型：`app/select-device-model.tsx`
- 选择效果：`app/select-effect.tsx`
- 效果预览：`app/effect-model-preview.tsx`
- 选择材质：`app/select-material.tsx`
- DIY 编辑器：`app/diy-editor.tsx`
- 图片裁剪/抠图：`app/diy-image-crop.tsx`
- 设计预览：`app/design-preview.tsx`
- 我的设计详情：`app/my-design-detail.tsx`
- 订单确认：`app/order-confirm.tsx`
- 订单成功：`app/order-success.tsx`
- 我的订单：`app/mine-orders.tsx`
- 订单详情：`app/order-detail.tsx`
