# 模块：账号、我的页、地址

## 入口文件

- `components/screens/mine/mine-screen.tsx`
- `components/screens/mine/login-screen.tsx`
- `components/screens/mine/login-code-screen.tsx`
- `components/screens/mine/address-management-screen.tsx`
- `components/screens/mine/address-form-screen.tsx`
- `features/account/*`
- `hooks/use-require-login.ts`

## 登录

- 需要登录的入口通过 `useRequireLogin` 拦截。
- 跳转登录页时要带 `returnTo`，并清理当前页弹窗。
- 典型入口：
  - 工艺页提交订单。
  - 订单相关操作。
  - 地址管理。

## 我的页入口状态

- 邀请好友入口本期屏蔽，不应在“我的”页展示。

## 地址

- 地址接口：`/v1/appUserAddress/*`
- 订单确认页需要有收货地址，否则提示添加地址并跳转地址创建页。

## 协议页

- 首页隐私协议弹窗中查看用户协议/隐私协议时，服务协议弹窗不应残留叠加。
- 路由跳转或打开协议详情前要确保当前 modal/sheet 状态关闭。

## 当前 lint 注意

- `components/screens/mine/about-screen.tsx` 有历史 unused warning：`aboutUs`。
- `components/screens/mine/address-form-screen.tsx` 有历史 unused warning：`router`。

