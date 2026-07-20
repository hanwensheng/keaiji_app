# keaiji_app_hui

壳爱记 App 原型工程，基于 **Expo Router + React Native**。

当前品牌基线：

- App 名称：`壳爱记`
- 打包图标、启动图与 favicon 统一由 `assets/images/keaiji-logo-source.png` 生成
- 桌面端通用图标产物位于 `assets/desktop-icons/`

当前重点链路：

- `/home` 首页与手机工艺页
- `/select-device-model` 机型选择
- `/select-effect` 效果选择
- `/select-material` 材质选择
- `/diy-editor` DIY 编辑器
- `/order-confirm` 订单确认
- `/mine-orders` 我的订单
- `/order-detail` 订单详情
- `/order-review` 订单评价
- `/mine` 我的账号中心
- `/mine-settings` 设置页与账号安全链路
- `/mine-login` 手机号登录链路

最近两天补齐的关键能力：

- 首页首启协议、新人礼包与设备识别弹层时序收敛
- 关于页隐藏入口支持“恢复首次进入状态”
- DIY 草稿目录与本地缓存可一键清空并回到首次进入基线
- 订单确认、我的订单、订单详情、订单评价链路补齐
- 订单半屏 sheet 的关闭时序、提交中禁用态与遮罩残留问题修复

## 启动

```bash
npm install
npm run start
```

常用校验：

```bash
npm run lint
npx tsc --noEmit
```

品牌资源更新：

```bash
npm run brand:generate
```

## 当前目录分层

```text
app/                     Expo Router 路由层
components/screens/      页面层
components/              业务组件层
features/                领域层
hooks/                   公共行为层
docs/                    项目文档
design/                  Figma / PR 参考资产
```

分层原则：

- `app/` 只保留路由包装与布局
- `components/screens/` 负责页面编排
- `components/` 放可复用 UI 模块
- `features/` 放领域状态、仓储与工具方法
- `hooks/` 放跨页面复用行为

## 关键文档

- [项目说明文档](docs/%E9%A1%B9%E7%9B%AE%E8%AF%B4%E6%98%8E%E6%96%87%E6%A1%A3.md)
- [页面与组件分层说明](docs/%E9%A1%B5%E9%9D%A2%E4%B8%8E%E7%BB%84%E4%BB%B6%E5%88%86%E5%B1%82%E8%AF%B4%E6%98%8E.md)
- [DIY 编辑器设计留痕](docs/plans/2026-04-16-diy-editor-design.md)
- [DIY 编辑器实施留痕](docs/plans/2026-04-16-diy-editor-implementation.md)
- [选择流程与编辑器界面修正留痕](docs/plans/2026-04-17-selection-and-editor-ui-polish.md)
- [Mine 与品牌配置实施留痕](docs/plans/2026-04-18-mine-and-brand-implementation.md)
- [订单链路实施留痕](docs/plans/2026-04-18-order-flow-implementation.md)
- [首页首启、缓存重置与订单交互修正留痕](docs/plans/2026-04-19-launch-cache-and-order-polish.md)
- [Mine 邀请好友实施留痕](docs/plans/2026-04-21-mine-invite-friends-implementation.md)
- [接口接入分析](docs/plans/2026-04-23-api-integration-analysis.md)
- [接口联调实施留痕（2026-04-27）](docs/plans/2026-04-27-api-integration-implementation.md)
- [后端接口契约确认与补充清单（一期）](docs/plans/2026-04-27-backend-api-contract-gap-list.md)

## 环境变量

项目使用 Expo 的 `EXPO_PUBLIC_*` 变量：

```bash
EXPO_PUBLIC_APP_ENV=development
EXPO_PUBLIC_API_BASE_URL=https://api.zhonghantong.vip/api
EXPO_PUBLIC_WS_BASE_URL=wss://api.zhonghantong.vip/ws
EXPO_PUBLIC_API_TIMEOUT=15000
EXPO_PUBLIC_WECHAT_APP_ID=wx1234567890
EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK=https://example.com/app/
```

真机调试时不要使用 `127.0.0.1`，应改为局域网 IP 或真实域名。

微信登录/支付基于原生模块，需使用 Dev Client 或正式构建包，`Expo Go` 不支持。
微信 `scheme` 与 iOS `associatedDomains` 会在构建时根据上述两个微信环境变量自动注入（见 `app.config.js`）。
