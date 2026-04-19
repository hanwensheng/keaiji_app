# 2026-04-18 Mine 与品牌配置实施留痕

## 1. 本轮目标

本轮主要完成两件事：

1. 将 App 品牌配置统一到“壳爱记”
2. 将 `mine` 从占位页补齐为可运行的账号中心原型链路

---

## 2. 品牌配置

### 2.1 App 名称

- `app.json`
  - Expo `name` 已改为 `壳爱记`

### 2.2 图标资源

以用户提供的 `Group 340` logo 为母版，当前已落地 SVG 源文件并生成以下资源：

- `assets/images/keaiji-logo-source.svg`
- `assets/images/keaiji-logo-adaptive.svg`
- `assets/images/keaiji-logo-source.png`
- `assets/images/icon.png`
- `assets/images/android-icon-foreground.png`
- `assets/images/android-icon-monochrome.png`
- `assets/images/splash-icon.png`
- `assets/images/favicon.png`
- `assets/desktop-icons/keaiji-logo.icns`
- `assets/desktop-icons/keaiji-logo.ico`

补充说明：

- Android 自适应图标背景色统一为 `#232323`
- `npm run brand:generate` 可重新生成整套品牌资源

---

## 3. Mine 路由补齐

本轮新增的账号中心相关路由：

- `/mine`
- `/mine-login`
- `/mine-phone-login`
- `/mine-login-code`
- `/mine-settings`
- `/mine-account-security`
- `/mine-system-permissions`
- `/mine-about`
- `/mine-faq`
- `/mine-help-feedback`
- `/mine-coupons`
- `/mine-addresses`
- `/mine-address-create`
- `/mine-address-edit`
- `/mine-set-phone-verify`
- `/mine-set-phone`
- `/mine-account-deletion`

说明：

- 继续采用 flat route，不新增嵌套路由目录
- `app/_layout.tsx` 已同步注册所有新的 stack screen

---

## 4. 页面与组件分层

### 4.1 页面层

新增 `components/screens/mine/`，承接账号中心整套页面：

- `mine-screen.tsx`
- `login-screen.tsx`
- `phone-login-screen.tsx`
- `login-code-screen.tsx`
- `settings-screen.tsx`
- `account-security-screen.tsx`
- `system-permissions-screen.tsx`
- `about-screen.tsx`
- `faq-screen.tsx`
- `help-feedback-screen.tsx`
- `coupons-screen.tsx`
- `address-management-screen.tsx`
- `address-form-screen.tsx`
- `set-phone-verify-screen.tsx`
- `set-phone-screen.tsx`
- `account-deletion-screen.tsx`

### 4.2 业务组件层

新增 `components/mine/` 作为账号中心复用组件层：

- `mine-ui.tsx`
  - 页面壳层
  - 卡片
  - 通用列表行
  - 主按钮 / 次按钮
  - 开关
  - Checkbox
- `mine-icons.tsx`
  - Mine 相关 icon

### 4.3 领域层

新增 `features/account/`：

- `types.ts`
- `repository.ts`
- `use-account-profile.ts`

承担职责：

- 登录态
- 手机号与脱敏显示
- 设置开关
- 微信绑定状态
- 地址列表
- 优惠券列表

### 4.4 公共行为层

新增 `hooks/use-transient-toast.ts` 统一管理轻提示显隐。

---

## 5. 关键交互

### 5.1 Mine 首页

- 默认展示“我的-已登录”风格首页
- 顶部右侧设置入口进入设置页
- 地址管理 / 优惠券 / 帮助与反馈等入口已接通
- 订单状态区当前保留原型提示

### 5.2 登录链路

- 一键登录页
- 其他手机号登录页
- 验证码输入页
- 验证码页内置演示码逻辑，便于原型联调

### 5.3 设置链路

- 设置页
- 账号安全
- 系统权限管理
- 关于我们
- 常见问题
- 帮助与反馈
- 退出登录

### 5.4 手机号与注销链路

- 旧手机号验证码校验
- 新手机号设置
- 账号注销确认

### 5.5 收货地址链路

- 收货地址列表页已按原型改成卡片式列表
- 新增 / 编辑收货地址页已接通
- 地址贴贴板支持折叠 / 展开，并会尝试识别粘贴文本里的联系人与手机号

---

## 6. 当前状态

本轮完成后：

- `mine` 不再是占位页
- 品牌名称与图标已统一到壳爱记
- Mine 页面、组件、状态分层已独立成型
- 文档路径与页面映射已同步更新
