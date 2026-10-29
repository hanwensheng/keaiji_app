# CLAUDE.md

刻爱记（keaiji_app）手机壳个性化设计 + 下单 App 的项目说明。本文件为 AI 编码助手（Claude Code、Qoder 等）与本仓库协作的权威指南；仓库内信息以**当前代码为准**，历史文档仅作上下文参考。

## 技术基线

- Expo SDK 54 / React Native 0.81 / React 19 / TypeScript ~5.9 / Expo Router 6
- 已开启：`typedRoutes`、`reactCompiler`（experiments）、`newArchEnabled: true`
- 状态管理：**无 Redux/Zustand**。采用「自定义 Hook + 领域仓储 repository + 内存 listener 订阅 + AsyncStorage/FileSystem 持久化」模式（如 `useAccountProfile` 订阅 `subscribeToAccountProfileUpdates`）
- 网络层：axios（`api/client.ts` 请求门面 + `api/interceptors.ts` 拦截器）
- 3D 预览：three.js 打包进统一 WebView Runtime（`assets/case-3d-viewer/`），非 RN 组件直渲
- 本地原生模块：`modules/keaiji-exit-app`（退出 App）、`modules/keaiji-factory-tiff`（历史模块名保留；工厂印刷图合成 `composeFactoryPng`：设计图居中叠加定位图后 PNG 输出，原 CMYK TIFF 编码已废弃）
- 微信登录/支付：`expo-wechat`，封装于 `features/wechat/client.ts`；**仅 Dev Client 或正式包可用，Expo Go 不支持**
- 阿里一键登录：`react-native-ali-auth-modern`，配合 `patches/` 原生补丁（postinstall 自动应用）

## 目录分层

| 目录                   | 职责                                                                                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/`                 | Expo Router 路由层，只放路由包装与布局（`_layout.tsx` 含字体加载、登录失效兜底、全局 Toast/网络监听）                                                                                 |
| `components/screens/`  | 页面编排层：`craft/`（选机→效果→材质→DIY→预览）、`order/`、`mine/`、`legal/`、`marketing/`、`tabs/`                                                                                   |
| `components/`          | 可复用业务组件：`diy-editor/`（画布/SVG 图层/工具栏/面板）、`order/`、`select/`、`home/`、`phone-case/`、`ui/`、`onboarding/`、`tab-icons/`                                           |
| `features/`            | 领域层：`account/`、`catalog/`、`diy-editor/`、`order/`、`wechat/`、`factory-composite/`（工厂图合成）、`app-cache/`、`my-designs/`、`hot-works/` 等 15 个模块（仓储 + hooks + 工具） |
| `hooks/`               | 跨页面复用行为（登录门禁、启动门禁、安全返回、设计比例换算等）                                                                                                                        |
| `api/`                 | axios 实例、拦截器、按域拆分的接口模块（`modules/auth.ts`、`catalog.ts`、`order.ts`、`user.ts`）、`openapi-types.ts`                                                                  |
| `utils/`、`constants/` | 通用工具（远程字段归一化、机型归一化、文件系统）、主题常量                                                                                                                            |
| `assets/`              | 图片/字体/3D 模型（`models/*.glb`）/`case-3d-viewer/`（查看器源码与生成 bundle，须同步提交）                                                                                          |
| `modules/`、`patches/` | 本地原生模块、原生依赖补丁源文件                                                                                                                                                      |
| `scripts/`             | 构建、版本、发布、检查脚本（详见下文）                                                                                                                                                |
| `docs/`                | 项目文档：`adr/`（4 份 ADR）、`plans/`（实施留痕）、`daily-reports/`（日报）                                                                                                          |
| `.codex/skills/`       | 强制变更工作流与 E2E 验证技能                                                                                                                                                         |

分层原则：`app/` 只保留路由包装与布局；页面编排放 `components/screens/`；可复用 UI 放 `components/`；领域状态/仓储/API 放 `features/`；跨页面行为放 `hooks/`。

## 常用命令

```bash
npm install                     # 安装依赖并自动应用原生补丁（postinstall）
npm run start                   # 启动 Expo 开发服务器
npm run start:go                # Expo Go 模式
npm run dev:hot                 # 局域网 + 微信登录/支付模拟（开发热调）
npm run android / npm run ios   # 原生构建（preandroid 会自动 prebuild + 补丁）
npm run lint                    # ESLint 校验
npx tsc --noEmit                # TypeScript 校验
npm run viewer:build            # 重打包 phone-case WebView 查看器（改源码后必须执行）
npm run brand:generate          # 重新生成品牌图标/启动图
npm run version:bump[:local]    # 统一升版本号（本地构建 10 分钟窗口复用）
npm run android:local:build     # 本地 Android release 构建 + 安装
npm run ios:local:build         # 本地 iOS 构建
npm run android:logs:*          # logcat 监听（app/js/api 多 scope）
npm run pgyer:publish           # 蒲公英发布
```

## 编码规范

- TypeScript + React Native 函数组件；遵循 `eslint.config.js`（Expo ESLint）
- 2 空格缩进；命名清晰具体（如 `select-effect-screen.tsx`、`order-ui.tsx`、`diy-editor-canvas.tsx`）
- 路由文件保持极薄：`export default () => <XxxScreen />`，逻辑下沉到 screens / features
- 避免在脏工作树做大面积重写，保留无关的本地改动
- 提交前必跑 `npm run lint` + `npx tsc --noEmit`；UI 改动附截图
- Commit 用简短 Conventional Commit 前缀（`feat:`/`fix:`/`chore:`）+ 中文或英文摘要，如 `feat: 优化舞台展示效果`
- PR 需包含：用户可见变更、影响页面、验证命令、测试设备；布局变更附截图或录屏

## 核心架构约定

**API 层**（`api/interceptors.ts`）：请求注入 `X-App-Env`、`X-Request-Id`、`Authorization`；业务码 `10000` 判定成功；`3003/3004/3005` 视为登录失效（去重 toast + 清 token + 跳 `/mine-login`，经 `getLatestLoginReturnTo()` 回跳）；HTTP 401 单飞（single-flight）刷新 token 后重放请求；业务错误默认全局 toast。

**Phone-case 3D 查看器**：业务继续从 `components/phone-case/` 兼容门面接入，底层由 `components/case-3d/` Host/适配器与 `features/case-3d/` 资源会话统一管理，并通过 WebView 加载 `assets/case-3d-viewer/case-3d-viewer.bundle`（源码 `viewer-entry.js`，全局 `Case3dViewerRuntime`）。DIY 纹理先转换为尺寸受控的会话 PNG，再以文件 URI 传给 Runtime；GLB 经 `features/app-cache/model-cache.ts` 缓存。页面失焦或 App 后台会销毁 WebGL Runtime，恢复时重建；WebView 进程最多自动恢复一次。**修改查看器源码必须 `npm run viewer:build` 并同步提交 bundle**；DIY 模型约定 mesh 名 `background`/`foreground` 为贴图目标，作者原样模型不受该贴图契约限制。

**DIY 编辑器**：原生 RN 实现（非 WebView）——`features/diy-editor/use-diy-editor.ts` 状态机 + `diy-editor-canvas.tsx`（react-native-svg 图层 + MaskedView 裁剪 + gesture-handler 手势）。Draft-First 模型：AsyncStorage 索引 + FileSystem 草稿目录持久化；导出用 `react-native-view-shot`，抠图走远端 `userCutoutApi` Service Seam（见 `docs/adr/0002~0004`，0001 的 Skia 方案已被实际 SVG 实现取代）。

**微信集成**：`app.config.js` 构建时按 `EXPO_PUBLIC_WECHAT_APP_ID` / `EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK` 动态注入 scheme 与 iOS `associatedDomains`；Expo Go 模式自动移除 expo-wechat 插件；支付含单飞防重与 AppState 宽限期处理；`EXPO_PUBLIC_WECHAT_AUTH/PAY_SIMULATION` 提供开发模拟。

**原生补丁**：`patches/react-native-ali-auth-modern+0.2.11/` 由 `scripts/patch-ali-auth-modern.js` 在 postinstall / `npm run native:patch` 时复制进 node_modules。

## 业务不变量（不可破坏）

- **编辑器提交 ≠ 下单**：提交只保存草稿，下单是独立业务动作
- **我的设计 = 已支付订单关联的草稿**；`pending-payment` 状态的订单不进入我的设计
- 印刷图上传一律两张：双层 = 背景/前景两组合成图；单层 = 背景合成图 + 前景纯定位图（不合成，带磁环用 `caseKnifeRingImageUri`，否则 `caseKnifeImageUri`，远端缺失回退本地 knife 兜底）
- 版本号统一由 `scripts/bump-app-version.js` 管理，禁止手改 package.json/app.json

## 强制变更工作流

涉及实现方案取舍、过度设计审查、任务边界或重复验证时，加载并遵循 [stop-that-shit](.codex/skills/stop-that-shit/SKILL.md)；用户显式调用时也必须加载。该 Skill 固定来自 [lennney/stop-that-shit 0.2.5](https://github.com/lennney/stop-that-shit/tree/0.2.5/skills/stop-that-shit)，仅安装在本项目，提供行为指导，没有 Hook 运行时拦截。

- 完整完成当前授权任务；只补齐真实缺口，避免无关重构、假设性防御和无变化的重复验证。
- `review`、`answer`、`monitor` 保持只读；`change` 仅允许当前任务及必要关联修改。
- 不削弱下述变更守护、业务不变量及必需验证；适用的检查通过且没有范围内阻塞后结束。
- 可在消息首行使用 `$stop-that-shit change -- 任务内容` 或 `$stop-that-shit review -- 审查内容` 明确模式。

任何 bug 修复、需求新增、功能改动、行为调整，**先加载并遵循 `.codex/skills/keaiji-change-guard/SKILL.md`**（用户显式禁用除外），并默认搭配 `.codex/skills/keaiji-simulator-e2e/SKILL.md` 做模拟器 E2E 验证（guest 路线 + 短信登录路线，短信码 `13100000001/111111`）。跳过 Simulator 需明确说明原因。相关技能：

- `keaiji-change-guard`：变更域分类、业务不变量守护、回归矩阵
- `keaiji-simulator-e2e`：双平台模拟器 E2E，JS 改动用现有 Dev Client + Metro，原生改动需重建
- `keaiji-diy-editor-e2e`：DIY 编辑器全流程回归
- `phone-case-model-audit`：GLB 模型网格/UV/可印刷区审计

## 文档体系

### 文档修改边界

- 以下三个文件默认只读：docs/项目说明文档.md、docs/页面与组件分层说明.md、docs/PROJECT_HANDOFF.md。只有用户当前任务明确要求修改对应文件时才可编辑；普通开发、修复、重构、验证和交付不得自动同步它们。
- 不向这三个文件追加日期、更新记录、批次进度、测试结果、耗时、提交/推送状态或会话交接。需要记录时使用对应专项文档（如 docs/diy-rebuild/、docs/plans/ 或 docs/daily-reports/），避免重复记录。
- 本规则优先于技能或其他文档中要求同步更新上述文件的旧指令；阅读这些文件不代表获得修改授权。

`docs/README.md` 是文档入口，定义了推荐阅读顺序与信息可信度优先级：**代码 > 架构指南/索引 > ADR > 历史文档**。关键文档：

- `docs/项目架构与维护指南.md`（分层/核心链路/数据边界/业务不变量）
- `docs/项目文件职责索引.md`（逐文件索引）
- `docs/页面与组件分层说明.md`、`docs/项目说明文档.md`
- `docs/adr/`（0001~0004，DIY 编辑器架构决策）
- `docs/plans/`（功能实施留痕）、`docs/daily-reports/`（日报）

## 环境变量

均以 `EXPO_PUBLIC_` 前缀注入（.env.development / .env.production / eas.json profile）：

| 变量                                                                       | 作用                                                                  |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `EXPO_PUBLIC_APP_ENV`                                                      | development/staging/production，写入 `X-App-Env` 请求头               |
| `EXPO_PUBLIC_API_BASE_URL`                                                 | HTTP 基础地址（默认 <https://api.zhonghantong.vip/api）>              |
| `EXPO_PUBLIC_WS_BASE_URL`                                                  | WebSocket 地址（缺省由 API 地址推导）                                 |
| `EXPO_PUBLIC_API_TIMEOUT`                                                  | 请求超时（默认 15000ms）                                              |
| `EXPO_PUBLIC_DEBUG_LOGS`                                                   | API 调试日志开关                                                      |
| `EXPO_PUBLIC_WECHAT_APP_ID` / `EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK`          | 微信 AppID / universal link（构建期注入 scheme 与 associatedDomains） |
| `EXPO_PUBLIC_WECHAT_AUTH_SIMULATION` / `EXPO_PUBLIC_WECHAT_PAY_SIMULATION` | 开发期模拟微信登录/支付                                               |
| `EXPO_PUBLIC_ALI_AUTH_CODE_IOS` / `EXPO_PUBLIC_ALI_AUTH_CODE_ANDROID`      | 阿里一键登录授权 code（按平台）                                       |
| `EXPO_PUBLIC_ONE_TAP_PRIVACY_URL` 等                                       | 一键登录授权页协议链接与标题                                          |

安全约定：不提交个人 token / 私钥 / 本地凭据；`ANDROID_KEYSTORE_*`、`PGYER_API_KEY` 等敏感值放 `.env.*.local`。真机调试避免 `127.0.0.1`，使用局域网 IP 或真实环境地址。

## 构建与发布

- EAS：projectId `5ccedad0-cbdb-4d9f-9f4c-d612432af758`；bundleId / package 均为 `com.jianxi.keaiji`
- `eas.json` profiles：`development`（Dev Client）/ `preview`（内部）/ `preview-apk` / `preview-ipa` / `preview-ipa-debug` / `ios-simulator` / `production` / `production-apk`，`appVersionSource: remote`
- 本地构建：`npm run android:local:build` / `npm run ios:local:build`（iOS 需 Mac + Xcode）
- 发布：`npm run pgyer:publish`（蒲公英）；iOS 上架走 `ios:build:prod` / `ios:submit:prod`
- 真机调试日志：`npm run android:logs:live`（JS 日志跟随）
