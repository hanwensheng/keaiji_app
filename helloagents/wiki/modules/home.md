# 模块：首页与我的设计

## 入口文件

- `app/(tabs)/home.tsx`
- `components/screens/craft/select-craft-screen.tsx`
- `components/home/home-entry-overlay.tsx`
- `components/home/home-start-panel.tsx`
- `components/home/unsupported-device-sheet.tsx`
- `components/home/device-not-detected-sheet.tsx`
- `components/home/my-designs-panel.tsx`
- `components/select/selection-page-shell.tsx`

## 启动弹窗顺序

当前规则：

1. 先等待 `useLaunchGates` 读取本地门禁。
2. 隐私协议未同意时，优先展示隐私协议弹窗。
3. 隐私协议同意后，首页空态才执行设备识别和设备 sheet。
4. 设备不支持或未识别时，只显示一个 sheet。
5. 跳转选择型号、缺少机型登记、登录等路由前，必须关闭当前 sheet。

## 设备识别

- 使用 `expo-device` 的品牌和型号信息。
- 先拉取 `/v1/bizBrand/findAllBySearch`。
- 再按品牌拉取 `/v1/bizModel/findAllBySearch`。
- 匹配成功后创建草稿，写入：
  - `brandName`
  - `brandLogoUri`
  - `modelName`
  - 机型图片、遮罩、GLB 等资产。

## 顶部草稿 tab

- 组件：`SelectionPageShell`。
- `BrandTabIcon` 优先使用 `brandLogoUri`，没有时才回退内置华为/苹果图标。
- 三点菜单 `MoreMenu` 包含：
  - 切换型号
  - 删除设计
- 菜单在 `activeDraftId` 变化时自动关闭，避免点击闪动或浮层残留。

## “我的设计”展示规则

“我的设计”只展示已支付订单关联的草稿。

代码位置：`SelectCraftScreen.hydrateDraftTabs`

核心逻辑：

- 调 `loadOrderRecords()` 获取订单。
- `isPaidDesignOrder(order)` 返回 true 时，订单 `product.draftId` 加入 `paidDraftIds`。
- `pending-payment` 订单不算已支付。
- 草稿索引里的 `status: 'ready'` 不再作为“我的设计”依据。

## 我的设计 logo

- 列表：`components/home/my-designs-panel.tsx`
- 详情：`components/screens/craft/my-design-detail-screen.tsx`
- 优先级：
  1. `draft.product.brandLogoUri`
  2. `DiyDraftIndexItem.brandLogoUri`
  3. 通过 `/v1/bizBrand/findAllBySearch` 按品牌名匹配 `CatalogBrand.logoUri`
  4. 内置品牌图标兜底

## 注意事项

- 不要在 DIY 编辑器提交设计后把设计插入“我的设计”。
- 不要用本地草稿 `ready` 状态渲染“我的设计”。
- 删除最后一个待提交草稿后，首页应回到空态/我的设计，不应被残留路由参数重新创建旧草稿。

