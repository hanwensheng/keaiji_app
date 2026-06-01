# keaiji_app_hui 项目约定

> 最后同步：2026-06-02。本文档按当前代码事实固化，后续改动若与文档冲突，以代码为准并同步更新文档。

## 技术栈

- Expo SDK 54，React Native 0.81，React 19，Expo Router 6。
- TypeScript 5.9，路径别名使用 `@/`。
- 本地持久化主要使用 `@react-native-async-storage/async-storage` 与 `expo-file-system`。
- 3D 手机壳预览使用 `react-native-webview` 加载 `assets/phone-case-viewer/phone-case-viewer.bundle`，运行 Three.js。
- 图片裁剪使用 `expo-image-manipulator`，编辑器导出使用 `react-native-view-shot`。
- 微信支付/授权通过 `expo-wechat` 封装在 `features/wechat`。

## 常用命令

- 类型检查：`npx tsc --noEmit`
- Lint：`npm run lint -- --no-cache`
- Expo 开发：`npm run dev:hot`
- iOS 本地构建：`npm run ios:local:build`
- Android 本地构建：`npm run android:local:build`

## 当前验证基线

2026-06-02 最近一次验证：

- `npx tsc --noEmit` 通过。
- `npm run lint -- --no-cache` 无错误，仅剩历史 warning：
  - `components/screens/mine/about-screen.tsx` 中 `aboutUs` 未使用。
  - `components/screens/mine/address-form-screen.tsx` 中 `router` 未使用。

## 工程约定

- 修改代码后必须同步更新 `helloagents/` 知识库，尤其是 `wiki/modules/*.md`。
- 不要用草稿 `status: 'ready'` 判断“我的设计”。当前业务规则是：只有已支付/待发货/待收货/已完成订单关联的草稿才进入“我的设计”。
- DIY 编辑器里的“提交设计”只保存当前设计导出图并返回上一页，不等于下单，也不能新增“我的设计”。
- 品牌 logo 应优先取 `/v1/bizBrand/findAllBySearch` 返回的 `brandLogo`，仓库层映射为 `CatalogBrand.logoUri`，草稿中保存为 `brandLogoUri`。
- 路由跳转前需要关闭当前页弹窗/浮层。原则上同一时刻只允许一个业务弹窗可见，避免登录页、裁剪页、协议页与上页弹窗叠加。
- 前端样式以当前设计稿实现为准，谨慎引入大范围重构；先沿用现有组件和局部状态结构。

## 关键入口文件

- 路由：`app/*.tsx` 和 `app/(tabs)/*.tsx`。
- 首页/工艺主链路：`components/screens/craft/select-craft-screen.tsx`。
- DIY 编辑器：`components/screens/craft/diy-editor-workspace.tsx`、`features/diy-editor/use-diy-editor.ts`。
- 草稿仓库：`features/diy-editor/repository.ts`。
- 订单仓库：`features/order/repository.ts`、`features/order/use-orders.ts`。
- 3D 预览：`components/phone-case/phone-case-model-viewer.tsx`、`components/phone-case/phone-case-design-preview.tsx`。
- 顶部机型 tab/三点菜单：`components/select/selection-page-shell.tsx`。

