# 2026-04-19 首页首启、缓存重置与订单交互修正留痕

## 1. 本轮目标

本轮主要收束三类问题：

1. 首页首次进入相关弹层的展示顺序与关闭时序
2. 关于页隐藏入口的“恢复首次进入状态”能力
3. 订单链路中半屏 sheet 关闭后卡死、遮罩残留、按钮无响应等交互问题

---

## 2. 首页首启链路修正

### 2.1 启动门禁状态统一由 `useLaunchGates` 管理

涉及文件：

- `hooks/use-launch-gates.ts`

本轮补充：

- 首次挂载时读取隐私协议与新人礼包标记
- 页面重新聚焦时再次读取本地状态

这样做的原因：

- 清空缓存后仅回到 `/home` 还不够，首页重新获得焦点时也必须重新判断“是否属于首次进入”

### 2.2 首页覆盖层时序收敛

涉及文件：

- `components/home/home-entry-overlay.tsx`
- `components/home/home-start-panel.tsx`
- `components/onboarding/privacy-consent-modal.tsx`
- `components/onboarding/welcome-gift-modal.tsx`

本轮补充：

- 协议弹窗、新人礼包、设备识别弹层之间增加过渡保护
- 在上一层关闭动画期间阻止下一层立即弹出
- 首页空态覆盖层采用淡入淡出，而不是直接闪切
- 首次启动协议弹窗已按最新 `0.1 首次启动app.svg` 更新为底部 sheet 样式，并移除顶部 logo

本轮结论：

- 首页当前不会再出现“门禁弹层叠闪”
- 已有草稿时不会先闪一层开始面板再回到真实首页

---

## 3. 恢复首次进入状态

### 3.1 隐藏入口位置

涉及文件：

- `components/screens/mine/about-screen.tsx`

当前交互：

- 在关于我们页连续点击版本号 7 次
- 打开“恢复首次进入状态”确认弹窗
- 确认后执行清理逻辑并返回首页根入口

### 3.2 缓存清理范围

涉及文件：

- `features/app-cache/repository.ts`

当前清理内容：

- 当前 App 写入的全部 `AsyncStorage` key
- DIY 草稿目录 `Paths.document/diy-drafts`

说明：

- 这里不再只删除部分白名单 key，而是直接清空当前 `AsyncStorage` 内全部 key
- 目标是尽量贴近“首次安装后首次进入”的视觉状态

### 3.3 全局页面重建

涉及文件：

- `features/app-cache/reset-signal.ts`
- `app/_layout.tsx`

当前实现：

- 通过 `useSyncExternalStore` 维护轻量的全局重建版本号
- 根布局 `Stack` 订阅该版本号作为 `key`
- 触发恢复时整棵导航树重挂载

这样做的原因：

- 仅清空本地存储并不能立即清掉各页面仍保存在内存里的状态
- 重建根导航树后，首页、我的、订单与首启弹层都能回到初始挂载状态

---

## 4. 订单链路交互修正

### 4.1 问题现象

主要问题：

- 某些 sheet 点击确认后屏幕像卡死
- 某些关闭动作后还能看到看不见的遮罩挡住点击
- 某些按钮快速点击后看起来没有交互

### 4.2 根因

订单链路当前底部半屏统一基于 `react-native-actions-sheet`。

问题根因不是按钮本身未绑定，而是：

- 业务在 sheet 还没完全关闭时就立刻执行 `router.push / router.replace`
- 或者在 sheet 关闭过程中立刻打开下一层弹层
- 同时提交中仍允许继续点击关闭按钮或遮罩

这些情况容易导致：

- 遮罩残留
- 点击命中丢失
- 页面像被冻结

### 4.3 通用订单 sheet 能力补齐

涉及文件：

- `components/order/order-sheet-ui.tsx`

本轮新增能力：

- `onAfterClose`
- `closeDisabled`
- 按钮 `disabled`
- 按钮 `loading / loadingLabel`
- 双按钮操作区统一支持确认按钮加载态

### 4.4 列表页与详情页时序修正

涉及文件：

- `components/screens/order/my-orders-screen.tsx`
- `components/screens/order/order-detail-screen.tsx`

当前统一处理方式：

- 先执行提交逻辑
- 成功后先 `setVisible(false)`
- 把下一步动作写入 `pendingSheetActionRef`
- 等 `onAfterClose` 触发后再跳路由或弹下一层

已覆盖动作：

- 去支付
- 取消订单
- 申请退款
- 确认收货并评价
- 退款成功确认返回

### 4.5 评价成功链路修正

涉及文件：

- `components/screens/order/order-review-screen.tsx`

当前处理：

- 评价成功 sheet 关闭后，再通过 `onAfterClose` 返回“已完成”订单列表

---

## 5. 当前原型限制

以下能力仍保留为原型占位：

- 物流详情
- 更多支付方式
- 评价页图片/视频上传
- 真实支付 SDK

这些按钮当前会给出 toast 提示，不属于未接线故障。

---

## 6. 本轮影响范围

核心模块：

- 首页首启覆盖层
- 启动门禁状态管理
- 关于页隐藏入口
- 本地缓存清理
- 根路由布局重建
- 订单确认 / 我的订单 / 订单详情 / 订单评价
- 订单通用半屏 sheet 组件

---

## 7. 校验

本轮完成后已执行：

- `npx tsc --noEmit`
- `npm run lint`

两项均通过。
