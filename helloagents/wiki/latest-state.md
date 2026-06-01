# 最新状态交接文档

> 最后同步：2026-06-02。其他窗口或其他 AI 接手时，先读本文件，再按模块读 `wiki/modules/*`。

## 当前项目状态

- 项目为 Expo/React Native 手机壳 DIY App。
- 当前核心链路已按代码事实固化：
  - 首页启动门禁和设备识别。
  - 手机型号、呈现效果、材质选择。
  - DIY 编辑器图片/抠图/文字/贴纸编辑。
  - 编辑器提交设计。
  - 工艺页提交订单。
  - 订单确认和微信支付。
  - 支付成功后展示到“我的设计”。
  - 我的订单、待付款、待发货、退款。
  - 3D 模型预览加载和渲染。

## 接手必读规则

1. DIY 编辑器“提交设计”只保存当前设计并返回上一页，不创建“我的设计”。
2. 只有提交订单并支付成功后，订单关联草稿才展示到“我的设计”。
3. 不能再用草稿 `status === 'ready'` 判断“我的设计”。
4. 工艺页提交订单前只保存预览图，不改草稿状态。
5. 我的设计列表和详情品牌 logo 必须优先使用 `/v1/bizBrand/findAllBySearch` 的 `brandLogo`。
6. 顶部手机品牌 tab 也应优先显示接口 logo。
7. 弹窗、sheet、modal 必须互斥；路由跳转前清理当前页浮层。
8. 首页隐私协议弹窗优先于设备未识别/不支持弹窗。
9. 没有选择呈现效果时，不能进入选择材质，给 toast 提示。
10. 抠图必须依赖接口成功返回，不允许原图兜底入稿。
11. 3D 预览加载等待期间必须显示 loading，不能白屏。
12. 订单确认页点击手机壳缩略图不要打开预览页。
13. 待发货订单按支付时间倒序；支付后 2 小时内允许申请退款并显示倒计时。
14. “我的”页邀请好友入口本期屏蔽。

## 最近修复固化

- `features/diy-editor/use-diy-editor.ts`
  - `submitDraft` 不再写 `nextDraft.status = 'ready'`。
- `components/screens/craft/select-craft-screen.tsx`
  - `hydrateDraftTabs` 只从已支付订单计算 `paidDraftIds`。
  - `handleSubmitOrder` 不再把当前草稿标记为 `ready`。
  - 我的设计卡片数据补充 `brandLogoUri`。
- `components/home/my-designs-panel.tsx`
  - `MyDesignCardItem` 增加 `brandLogoUri`。
  - `BrandMark` 优先渲染远端 logo。
- `components/screens/craft/my-design-detail-screen.tsx`
  - 详情页品牌 logo 优先取草稿，缺失时从品牌接口兜底匹配。
- `components/select/selection-page-shell.tsx`
  - 三点菜单在切换草稿时关闭，避免点击无效/闪动。
- `components/diy-editor/diy-editor-selection-actions.tsx`
  - 字体/颜色浮层为紧凑布局，选中态蓝色。
- `components/phone-case/phone-case-model-viewer.tsx`
  - 保留当前 3D WebView/Three.js 渲染方式和加载态。

## 文档导航

- 项目约定：`helloagents/project.md`
- 项目概览：`helloagents/wiki/overview.md`
- 架构：`helloagents/wiki/arch.md`
- API：`helloagents/wiki/api.md`
- 数据模型：`helloagents/wiki/data.md`
- 首页/我的设计：`helloagents/wiki/modules/home.md`
- 工艺选择：`helloagents/wiki/modules/craft-selection.md`
- DIY 编辑器：`helloagents/wiki/modules/diy-editor.md`
- 订单支付：`helloagents/wiki/modules/order.md`
- 3D 预览：`helloagents/wiki/modules/preview-3d.md`
- 账号/我的页：`helloagents/wiki/modules/account.md`

## 验证基线

最近验证命令：

- `npx tsc --noEmit` 通过。
- `npm run lint -- --no-cache` 无错误，剩余 2 个历史 warning：
  - `components/screens/mine/about-screen.tsx` 的 `aboutUs`
  - `components/screens/mine/address-form-screen.tsx` 的 `router`

