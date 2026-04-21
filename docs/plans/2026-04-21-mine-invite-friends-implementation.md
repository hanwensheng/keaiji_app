# 2026-04-21 Mine 邀请好友实施留痕

## 1. 本轮目标

本轮主要补齐 Mine 中“邀请好友”相关两张新设计稿：

1. 邀请好友拿津贴页
2. 已获得服务津贴页

---

## 2. 路由与页面

本轮新增路由：

- `/mine-invite-friends`
- `/mine-service-allowance`

本轮新增页面层文件：

- `components/screens/mine/invite-friends-screen.tsx`
- `components/screens/mine/service-allowance-screen.tsx`

同时将 Mine 首页中“邀请好友”入口从临时的 `/welcome-gift` 改为正式的邀请好友页。

---

## 3. 账号域扩展

为了让页面具备原型交互，而不只是静态布局，本轮在 `features/account/` 中新增了邀请好友原型数据：

- `inviteCode`
- `submittedInviteCode`
- `invitedCount`
- `orderedCount`
- `earnedAllowance`
- `withdrawableAllowance`
- `records`

新增能力：

- 归一化邀请码输入
- 提交朋友邀请码
- 领取单条服务津贴

---

## 4. 页面交互

### 4.1 邀请好友页

- 顶部展示邀请须知
- 展示我的邀请码与复制按钮
- 支持填写朋友邀请码并提交到本地原型数据
- 展示邀请汇总卡片
- “已获得服务津贴”指标可进入津贴详情页
- 邀请记录中“点击领取”会切换为“已领取”

### 4.2 已获得服务津贴页

- 展示当前收入金额
- “立即提现”先走弱提示，占位后续真实提现链路

---

## 5. 设计还原说明

本轮实现以以下设计稿为准：

- `design/figma-exports/mine/15.5 邀请好友.svg`
- `design/figma-exports/mine/15.6 已获得服务津贴.svg`

实现时继续沿用现有 Mine 视觉体系：

- `MinePageShell`
- `MineCard`
- `AppToast`
- `features/account` 本地原型状态

---

## 6. 校验

本轮已执行：

- `npx tsc --noEmit`
- `npm run lint`

结果：

- 通过
