# Keaiji App Handoff Map

本文只维护当前接手摘要、阻塞和验证入口。DIY 重构详细进度统一记录在 [DIY 步骤入口](./diy-rebuild/ui-operation-steps.md) 及对应任务文档。

## 当前接手：登录入口与账号草稿隔离

实现和验证集中见 [登录与草稿隔离任务记录](./plans/2026-10-20-登录与草稿隔离.md)。待补 iOS/Android 游客、短信登录及草稿重开 UI 验收；既有首页提交测试失效情况也在任务记录中说明。

## 2026-10-20 提交归档

用户已授权提交全部工作区变更；本次包含 DIY 保存/提交/重复图层/支付上传优化、Android SVG 原生补丁及已有 iOS CocoaPods 镜像插件，未推送。292 项自动回归、TypeScript、lint（0 error / 19 条既有 warning）与 diff check 通过；平台未验收范围保留。完整范围及 Git 追溯见 [提交记录](./daily-reports/2026-10-20-DIY优化提交记录.md)。下方“未提交”描述为此前轮次的历史状态。

## 2026-10-19 重复图层修复（当前续项）

- 编辑器复制的同 URI 图片按场景整体应用背景参考透明度，避免逐张半透明叠加透底；前景、PNG Alpha 和 30% 越界辅助保留。
- 画布按图层 ID/场景/来源/挂载实例等待图片、描边、蒙版、磁环、底图与镜头图，完成后跨两帧才交接/截图；旧实例晚到回调不能解锁新节点。
- 总览占位与画布统一透明度/几何/层序；恢复文案延迟 160ms；占位至少保持 480ms，画布与字体连续就绪 120ms 后直接移除，不做淡出。
- 成图缓存升级 print-v4 / preview-v3。订单确认的草稿入口只展示当前完整制作组的合成图，缺失/加载失败提供重新生成并禁付；历史订单快照不变。上传仍只在立即支付后发生。
- **新增 Android 原生依赖补丁**：react-native-svg 15.12.1 缓存命中不发送 onLoad，离屏节点又依赖 draw 才解码；补丁逐节点主动解码并发送成功回调，阻断旧来源结果。统一入口 scripts/patch-native-dependencies.js 包含已有阿里补丁和新 SVG 补丁，安装/原生构建均调用；**Android 必须重建 Dev Client，旧二进制不能只热更新本次 JS**。iOS 原生代码未修改。
- 本轮 Android debug/arm64 已构建并覆盖安装；定向 ADB 实测 reload→首页 DIY→总览恢复正常，16 层设计提交单次 5946ms，确认页与实际合成 PNG 均有设计+模型；两张印刷图 1886×3902。自动验证 292 项通过，TypeScript/lint/diff check 通过（19 条既有 warning）。iOS 视觉、单层及完整编辑 E2E 尚未验收，未创建订单/支付。
- 本轮验证与剩余验收集中记录在 [重复图层修复记录](./plans/2026-10-19-DIY重复图层与总览过渡修复.md)。之前 279 项/耗时基准属于上一版，不能作为本次渲染版本的真机验收。保持原暂存区，不提交不推送。

## 1. Five-Minute Mental Model

```text
Expo Router route wrappers (app)
  -> page orchestration (components/screens)
     -> reusable UI/business components (components)
     -> domain state and repositories (features)
        -> transport/auth (api)
        -> pure helpers (utils)
        -> native modules (modules)
```

The main product path is:

```text
launch/privacy
  -> home/device recognition
  -> device/effect/material selection
  -> single or dual DIY editor
  -> in-memory 3D preview session
  -> order confirmation (local images ready; no upload yet)
  -> WeChat Pay
  -> order list/detail/refund/receive/review
```

The codebase currently contains 47 route/layout files, 55 screen files, 50 feature files, 18 API files, two local native modules, a bundled Three.js viewer, and native factory TIFF templates.

## 2. Current Validation Baseline

Verified on 2026-07-15:

- `npx tsc --noEmit`: passes.
- `npm run lint`: passes with 0 errors and 7 unused-code warnings.
- There is no dedicated automated test command.

Do not repeat the old handoff claim that TypeScript fails in the DIY repository or device selection screen. That statement is obsolete.

The remaining lint warnings are in:

- `components/device-model/brand-switch-tabs.tsx`
- `components/screens/mine/address-form-screen.tsx`
- `components/screens/tabs/hot-work-detail-screen.tsx`
- `components/select/selection-page-shell.tsx`

## 3. Boot And Global Providers

### `app/_layout.tsx`

Responsibilities:

- Loads nine commercial DIY fonts.
- Disables font scaling globally for `Text` and `TextInput`.
- Restores auth with `initializeAuthSession()` before rendering navigation.
- Registers the auth-expired redirect to `/mine-login` with the latest `returnTo`.
- Mounts `GestureHandlerRootView`, `SafeAreaProvider`, navigation theme, root Stack, status bar, global toast, and network monitor.
- Does not create or upload a composed GLB during DIY. New order payloads write the selected catalog bare-model GLB URL to `showModel`; `printImg1` and `printImg2` remain the source of truth for the final printable layers.
- App order creation uploads editor-exported design images only: single-layer orders send `printImg1`, dual-layer orders send background `printImg1` and foreground `printImg2`; management tooling combines them with the model cutter image.
- Uses the app reset signal as the Stack key so the hidden cache-reset action rebuilds navigation state.

The root loading view is separate from the first-route launch screen. Keep both states coherent when changing branding or startup behavior.

### `app/index.tsx` and `LaunchScreen`

The root route does not redirect directly to `/home`. It renders `components/onboarding/launch-screen.tsx`:

```text
read launch_gate_privacy_accepted
  -> immediately begin GIF + fixed effect/material media prewarm in background
  -> accepted: router.replace('/home')
  -> not accepted: show PrivacyConsentModal
     -> agreement/privacy: hide modal, push legal route, show it again on return
     -> accept: persist flag, replace home without waiting for prewarm
     -> reject: keaiji-exit-app
```

### `app/(tabs)/_layout.tsx`

- Tabs are `home`, `hot`, and `mine` using `FloatingTabBar`.
- Mine tab access is intercepted when no access token exists.
- The login route receives a `returnTo` value so successful login can continue the original workflow.

### `NetworkFloatingMonitor`

- Mounted globally but hidden by default in production.
- `EXPO_PUBLIC_NETWORK_MONITOR_ENABLED` can explicitly enable or disable it.
- Probes current network type, API, OSS, Baidu, Tencent, and Aliyun.
- It is a diagnostic overlay, not application connectivity truth; business requests still use API errors and NetInfo state.

## 4. Core Product Flows

### 4.1 Home, Device Recognition, And Draft Tabs

- 首页顶部“我的设计”不是固定占位 Tab：仅在 `/v1/appUserDesign` 返回至少一条记录后渲染。无远端设计时默认恢复首个本地草稿；两者都没有时由 `HomeEntryOverlay` 承接开始创作，不能出现没有任何选中 Tab 的中间态。

Primary files:

- `components/screens/craft/select-craft-screen.tsx`
- `components/home/home-entry-overlay.tsx`
- `components/home/home-device-recognition-animation.tsx`
- `features/home-entry-animation/repository.ts`
- `features/device/device-info.ts`
- `features/device/supported-device-draft.ts`
- `utils/normalize-device-model.ts`

Target flow after the DIY rebuild:

```text
app/diy-editor.tsx
  -> components/screens/craft/diy/index.tsx
  -> index.logic.ts / index.api.ts / index.type.ts
  -> workspace/index.tsx + workspace/components/*
  -> features/diy/editor + document + draft + export + preview
```

Current home/device flow:

```text
SelectCraftScreen
  -> read draft index + scoped orders
  -> split pending drafts from paid-order design drafts
  -> no pending draft and no paid design: HomeEntryOverlay
  -> read/normalize native device model
  -> match remote catalog
     -> supported: warm model/effect assets, create draft on start
     -> unsupported: registration or choose another model
     -> not detected: manual model selection
```

The recognition animation decision is evaluated whenever a cold start reaches the home screen. It only uses the local `home.device-recognition-animation.open-count.v1` `openCount`: launches 1-3 show the animation once per App process, and launch 4+ stays hidden. Existing drafts, login recovery, and order recovery must not bypass a positive decision; only the empty-home entry panel continues into device recognition and its failure sheets after the GIF collapses. LaunchScreen downloads the bundled GIF through `features/home-entry-animation/recognition-gif.ts` and obtains its native local URI; `Image.prefetch` is only a bounded prewarm and must not block launch when Android release cannot prefetch a local GIF. A positive decision must remain reusable across transient entry-panel remounts and is consumed only after the animation collapses. The model image and creation action stay hidden while the decision is pending. The GIF is rendered from that local URI by the native React Native `Image` path on both platforms; do not replace its real image-ready signal with a WebView HTML load event and do not dismiss the animation from image error events. A render error waits before revalidating and remounting the URI, so it cannot spin synchronously on the module source. The display remains visible for the configured playback duration after the real image load before collapsing and revealing the detected model or opening the failure sheet. The animation layer must not retain touch control. AboutScreen's seven-version-tap reset explicitly awaits `clearDeviceRecognitionAnimationCache()`, which removes current/legacy counters and resets the module-level launch decision. Uninstalling the App removes AsyncStorage and naturally restarts the three-launch count.

All business bottom sheets go through `components/ui/bottom-sheet-modal.tsx`, which is now a controlled React Native `Modal` with native-driven backdrop fade and sheet slide transitions. Do not restore imperative ActionSheet `show/hide` coordination or a module-level owner queue: a missed native callback can leave an invisible modal intercepting every touch while later sheets wait. Navigation, export, and submit work that must happen after dismissal belongs in `onAfterClose`, after the close animation completes. Home device sheets additionally use the synchronous `features/sheet-queue` state and clear it when the entry overlay unmounts.

Device detection uses `react-native-device-info` as its only source. `getModel()` and `getBrand()` are primary; iOS also uses `getDeviceId()`, while Android adds `getDevice()`, `getProduct()`, and a brand-prefixed `getDeviceName()`. Android model/device identifiers are matched through the brand-scoped generated index in `utils/android-device-aliases.generated.ts`, refreshed with `npm run device-aliases:generate`; unknown identifiers remain a truthful fallback and never trigger a guessed catalog match. Catalog matching still normalizes brand prefixes and connectivity suffixes. Expo Go has no native plugin and must follow the manual model-selection path; there is no `expo-device` or custom-native-module fallback.

Critical invariant: My Designs is derived from paid-order-linked draft IDs. A draft marked ready is not automatically a design. Paid orders retain a model and preview/print-image product snapshot, so My Designs must remain available after a local draft is absent; a surviving draft can only enrich that immutable snapshot.

### 4.2 Device, Effect, And Material Selection

Primary files:

- `components/screens/craft/select-device-model-screen.tsx`
- `components/screens/craft/select-effect-screen.tsx`
- `components/screens/craft/effect-media-stage.tsx`
- `components/screens/craft/select-material-screen.tsx`
- `components/select/selection-option-page.tsx`
- `features/catalog/repository.ts`
- `features/catalog/effect-media.ts`
- `features/catalog/effect-model-prefetch.ts`
- `features/diy-editor/repository.ts`

Selection results are persisted into `DiyDraft.product`; returning screens rehydrate from the repository. Do not make route params the source of truth.

Effect rendering currently uses:

- A central `PhoneCaseEffectStageViewer` for the active model pool.
- Static-image side previews in current selection/full-screen callers.
- Preloading of catalog effect models after supported-device resolution or manual model selection.
- Conservative render quality when width is at most 360, device year class is at most 2020, or memory is at most 4 GB.
- The full-screen action navigates to `/effect-model-preview`; do not restore an accelerated React Native `Modal` that remounts the WebGL viewer, because Android renderer/context transitions can terminate the app under load or repeated taps.
- `/material-model-preview` uses the same black `blackGrid` stage as My Design and Hot Work details.
- Hot Work detail renders `phoneCaseLink3d` as an authored finished GLB: preserve every mesh, material, texture, and visibility state instead of applying the DIY `background` / `foreground` mapping contract.
- Catalog effect models and material preview models use the same authored-GLB contract in selection, fallback, and full-screen paths. Do not inject DIY textures or rewrite `background` / `foreground`; mapped rendering remains limited to DIY/design/order preview flows.

Material cannot be opened before an effect is selected.

### 4.3 DIY Editor

DIY 编辑器的阶段状态与验证命令统一见 [DIY 步骤入口](./diy-rebuild/ui-operation-steps.md) 和 [统一验收](./diy-rebuild/verification.md)。

详细 DIY 阶段状态、变更文件和验证证据请从 [DIY 步骤入口](./diy-rebuild/ui-operation-steps.md) 按需阅读；本节只保留编辑器的稳定接入边界。

### 4.4 Preview And 3D Rendering

Primary files on `diy_rebuild`:

- `features/diy/preview/session.ts`
- `components/screens/craft/diy/design-preview/**`
- Legacy fallback: `features/diy-editor/preview-session.ts`, `components/screens/craft/design-preview-screen.tsx`
- `components/phone-case/phone-case-design-preview.tsx`

Effect selection, material model preview, and hot-work detail use `renderModelAsAuthored`: every GLB mesh and authored PBR material remains visible, and the viewer does not require printable-layer compatibility for these catalog previews. Authored models and every stage use Neutral tone mapping with exposure `0.72`, environment intensity `0.30`, ambient light `0.25`, key light `0.35`, and fill light `0.06`; DIY mapped previews use the ACES profile. Authored transparent materials are cloned without replacing their maps or PBR parameters, keep `depthWrite=false`, and receive deterministic object ordering so a layered `base`/`background`/`foreground` GLB cannot lose its foreground when the camera crosses a transparent-sort boundary. This is render stabilization, not mesh filtering or texture remapping.
- `components/case-3d/`（新 3D Host 与单模型/舞台实现）
- `features/case-3d/`（协议、配置、会话纹理）
- `components/phone-case/phone-case-model-viewer.tsx`、`phone-case-effect-stage-viewer.tsx`（兼容门面）
- `features/app-cache/model-cache.ts`
- `features/phone-case/default-model.ts`
- `assets/case-3d-viewer/viewer-entry.js`
- `assets/case-3d-viewer/case-3d-viewer.bundle`

Design preview passes only `sessionId` through the route. The payload is stored in memory and does not survive a full reload.

`PhoneCaseDesignPreview` owns model/fallback/loading/retry behavior. When a caller sets `expectModel` but has no remote model URL, it loads `assets/models/iphone17promax-clean.glb` as the default model.

`components/case-3d` owns model/texture preparation, HTML, versioned WebView messages and recovery. On native platforms it writes the lightweight Host HTML to the model-cache directory and loads that `file://` document so iOS applies `allowingReadAccessToURL` to cached models and session PNG textures; web keeps the inline HTML path. The temporary Host document is deleted with the WebView lifecycle. The bundled Runtime owns Three.js scenes and idempotent GPU disposal. Renderer/content-process loss is rebuilt once; a repeated loss becomes a visible failure/2D fallback.

In `blackGrid` mode, both public viewers use the same Runtime grid and camera behavior; review both single-model and effect-stage callers for any grid change.

Both modes now share quality and lifecycle configuration. DIY textures are materialized as session-owned PNG files capped by quality (`custom=2048px`, `high/balanced=1536px`, `performance/low=1024px`) and mapped only to the `background` / `foreground` contract; authored catalog/work models preserve their original materials. A quality preset applies the same WebGL pixel ratio on iOS and Android instead of clamping it to WebView `devicePixelRatio`. The visible center model in the effect stage honors only its explicit quality or the global default; device heuristics may limit concurrent model residency but must not silently lower center quality. HTML must not contain generated DIY Base64.

On Android, non-`low` quality uses progressive real-model startup. Hidden warm-up frames use pixel ratio `1`, PMREM creation is deferred until the model and textures have settled, and the canvas is revealed only after target-quality stable frames. iOS starts at target quality but also waits for stable WebGL frames before reporting loaded. `INTERACTION_QUALITY_REDUCTION_ENABLED` is the single global gesture-quality switch and defaults to `false`, so dragging keeps the selected pixel ratio; do not add page-specific copies. The first left/right ready hint also stays at target quality and must not resize the Canvas. The first quality profile per App run reports CSS viewport, Drawing Buffer, device DPR and GPU limits for cross-platform comparison. The current Runtime does not create shadows. Losing route focus or backgrounding the App disposes and unmounts the Runtime; returning rebuilds it from the current configuration.

Do not add more persistent WebViews to fix a black-screen issue. Trace cache readiness, focus/AppState recovery, viewer messages, and model/material mapping first.

### 4.5 Order, TIFF, And Payment

Primary files:

- `components/screens/order/order-confirm-screen.tsx`
- `components/screens/order/my-orders-screen.tsx`
- `components/screens/order/order-detail-screen.tsx`
- `features/order/repository.ts`
- `features/order/display-status.ts`
- `features/wechat/client.ts`
- `features/factory-tiff/**`
- `modules/keaiji-factory-tiff/**`

Flow:

```text
home submit
  -> require login with order-confirm returnTo
  -> require current print images
  -> OrderConfirmScreen
     -> account address + draft product snapshot
     -> pay tap: at most 2 concurrent image uploads with per-file retry reuse
     -> createPaidOrder
        -> resume existing pending order for the same draft when possible
        -> backfill missing draft brand/model catalog identity
        -> reuse product IDs and remote print images from the order snapshot for rebuy
        -> reject requests missing OpenAPI-required product fields
        -> otherwise create remote order
        -> requestWechatPay
     -> paid: order-success
     -> uncertain/pending: mine-orders
```

Address selection from order confirmation is an in-memory choice scoped to that confirmation flow; it must not call `setDefaultAddress`. The address-book default flag can change only through the create/edit address form.

For an existing order, pending-payment and pending-shipment address cards show the edit icon. With `addressUpdateNum < 1`, it routes to `/mine-addresses?mode=order-edit&orderId=<id>&selectedAddressId=<id>`; otherwise it explains that the one allowed change has been used. This mode reuses address CRUD, displays the selected radio state, and calls `updateOrderAddress` only after the user presses `提交修改` and confirms the production warning. A successful update must refresh the order snapshot and must never mutate the address-book default flag. When a remote refresh omits the count or returns a lower count, preserve the larger locally confirmed count so the one-time limit cannot reopen.

Guest checkout login must preserve the order-confirm `returnTo` through login method, phone, and SMS-code routes. On success, `returnAfterLogin` dismisses the whole authentication sub-stack before pushing `returnTo`; an order-confirm back action must therefore return to the original craft/home stack, never a login screen.

The select-effect center stage uses one active WebView model. On capable devices it renders at `high`; only the existing small/old/low-memory device threshold may reduce quality. Launch preloads the viewer bundle, while startup prefetch starts the initial effect GLB at high priority and remaining assets stay low priority. Do not add a hidden or persistent root WebView as a warmup: iOS native WebViews can outlive a side-swipe transition and intercept the returned screen's touches. The stage must resolve the active cached file before allowing a remote fallback, immediately render its fixed independent grid, and then parse only the active model; select-effect sets its neighbor-parse radius to `0` so background GLTF parsing cannot stutter a user's drag gesture. The grid camera and geometry must never be rebuilt from a model's bounds or copied from the interactive model camera.

Both the home My Designs tab and My Orders list use native `RefreshControl` for pull-to-refresh. Keep vertical bounce enabled even for short or empty lists; each pull must call the remote list repository and retain current cards while the native spinner and title animate. Do not convert this into a local-cache-only reload.

Native splash content is intentionally blank. The Expo splash plugin must use `assets/images/splash-blank.png` at `1px` on a white background; Android `MainActivity` and `Theme.App.SplashScreen` render only this blank resource, while iOS LaunchScreen remains a platform-required blank storyboard. The React `LaunchScreen` is the only user-visible startup presentation.

Payment protection exists at two levels:

- Page refs/state block repeated taps.
- The order repository searches cached pending orders by `sourceDraftId` before creating another order.

`OrderProductSnapshot` persists brand, model, effect, and material identifiers. Remote order mapping must keep those fields so rebuy does not depend on a local DIY draft. The save boundary validates every OpenAPI-required product field before calling `/v1/ordOrder/save`.

DIY drafts remain device-local and survive logout/login, with account-scoped indexes and active IDs in @keaiji/diy-v3/accounts. Only the active account can access its drafts. Legacy device-level v3 indexes are claimed once by the existing signed-in user or the first successful login. Schema v3 bodies and asset paths remain unchanged; flat storage DTOs are mapped to the nested domain document. Order confirmation re-checks auth and reloads its draft/order snapshot whenever the screen regains focus.

Current production factory composition runs on the management backend. The App exports the model-specific design PNGs and uploads them only on Pay. Historical factory-composite/native fields remain for compatibility; the new payment path does not invoke local composition.

### 4.6 Account And Mine

Primary files:

- `components/screens/mine/login-screen.tsx`
- `components/screens/mine/phone-login-screen.tsx`
- `components/screens/mine/login-code-screen.tsx`
- `features/account/repository.ts`
- `features/account/one-tap-client.ts`
- `features/account/login-navigation.ts`
- `features/account/login-return-to.ts`
- `features/wechat/client.ts`
- `api/auth-session.ts`
- `api/interceptors.ts`

SMS, WeChat, and one-tap login converge on token/profile synchronization and return navigation. One-tap and WeChat real behavior requires a native build. Auth-sensitive endpoints must use the configured API client and interceptors.

## 5. Persistence And Ownership

| Data | Owner | Storage/transport |
| --- | --- | --- |
| Auth tokens | `api/auth-session.ts` | AsyncStorage `auth.tokens.v1` + in-memory auth adapter |
| Account snapshot | `features/account/repository.ts` | AsyncStorage `account.profile.v1` |
| Draft index | `features/diy/draft/storage.ts` | Account-scoped AsyncStorage `@keaiji/diy-v3/accounts` |
| Active draft | `features/diy/draft/storage.ts` | Per-account activeDraftId in `@keaiji/diy-v3/accounts` |
| Draft assets/body | `features/diy/draft/storage.ts` | FileSystem `diy-documents-v3/` + storage fallback |
| Orders | `features/order/repository.ts` | Remote API + scoped `order.records.v1:<scope>` cache |
| Model/texture cache | `features/app-cache/model-cache.ts` | FileSystem document cache |
| Preview route payload | `features/diy/preview/session.ts` | In-memory map only; route passes short `sessionId` |
| Launch gates | `LaunchScreen` / `use-launch-gates.ts` | AsyncStorage |
| Recognition animation | `features/home-entry-animation/repository.ts` | AsyncStorage + module-level decision promise |
| Factory TIFF | `features/factory-tiff` | cache file + draft status fields |

账号注销为最终操作：倒计时确认后调用 /userOff，成功后清理当前账号 DIY 草稿、auth token、账号快照和订单缓存，再替换到登录页；保留其他账号草稿。模型/纹理缓存、启动协议和机型识别动画不随注销清理。后端不提供取消注销接口。

## 6. Business Invariants To Protect

1. Editor submit saves the design; it does not place or pay for an order.
2. My Designs contains paid-order-linked drafts only. Pending-payment orders do not qualify.
3. A material cannot be selected before an effect.
4. A single-layer order needs print image 1; a dual-layer order needs both print images.
5. Changing visual product/editor state must invalidate stale export/TIFF output.
6. Order history uses an order product snapshot, not mutable live draft state.
7. Login redirects must preserve and consume `returnTo`.
8. Sheets and modals must not overlap; close before routing or opening the next layer.
9. Brand logos prefer the catalog `brandLogo` mapping stored on the draft.
10. Preview sessions are ephemeral and route params must stay lightweight.
11. Viewer source and generated bundle must stay synchronized.
12. Native features must retain a clear unavailable/degraded path for Expo Go or web.
13. Every DIY 360-degree preview entry requires visible background content: single-layer drafts use the primary print scene, while dual-layer drafts require the background scene. Missing content keeps the entry disabled.

## 7. Where To Start Common Changes

| Task | Start here | Also inspect |
| --- | --- | --- |
| Startup/privacy | `components/onboarding/launch-screen.tsx` | privacy modal, legal screens, exit module, reset flow |
| Home/device matching | `home-entry-overlay.tsx` | device info, normalization, supported-device draft, animation repository |
| Draft tabs/My Designs | `select-craft-screen.tsx` | DIY index, scoped orders, paid-design predicate |
| Effect carousel/performance | `effect-media-stage.tsx` | select-effect screen, effect media mapping, effect stage viewer, prefetch |
| Material behavior | `select-material-screen.tsx` | catalog mapping, selection shell, draft invalidation |
| DIY canvas/gestures | `diy-editor-workspace.tsx` | canvas element, selection overlay/actions, constants, use-diy-editor |
| Draft persistence | `features/diy/draft/storage.ts` | `features/diy/document/mapping.ts`, rendered-image lifecycle, file-system helpers, callers |
| Design preview/texture | `preview-session.ts` | design preview screen, design preview component, model viewer |
| Three.js scene/viewer | `phone-case-model-viewer.tsx` | viewer-entry.js, generated bundle, GLB mesh/material conventions |
| Login/return path | `features/account/repository.ts` | login screens, login navigation, one-tap, WeChat, auth interceptors |
| Order/payment | `features/order/repository.ts` | order screens, display status, WeChat client, scoped cache |
| Factory TIFF | `features/factory-tiff/index.ts` | template, iOS/Android module, draft invalidation, order confirm |
| App icon/logo | `app.json` and source logo assets | brand generation script, launch/about/onboarding, Android/iOS icons |
| Build/release | `package.json`, `eas.json` | app config, local build scripts, `IOS_EAS_BUILD_FLOW.md` |

## 8. Regression Matrix

| Changed area | Minimum regression |
| --- | --- |
| Root layout/auth | cold start with/without token, auth expiry, login return, reset navigation |
| Privacy/legal | first install, open both agreements and return, accept, reject, cache reset |
| Device/home | supported, unsupported, not detected, animation once per launch, manual model fallback |
| Catalog/effect | initial load, arrows/swipe, full-screen enter/exit, low-end quality, model retry |
| DIY | create/reopen draft, image crop, move/scale/rotate, layer order, undo/redo, single/dual export |
| Preview/viewer | remote model, default model, texture mapping, background/foreground rules, app background/foreground |
| Order/payment | unauthenticated return, repeated tap, existing pending order, WeChat return, status refresh, timeout |
| TIFF/native | single/dual output, missing image, retry, file export, Expo Go unavailable state, iOS and Android |
| Account | SMS, WeChat bind, one-tap fallback, logout/expired token, scoped order cache |

Always run:

```bash
npm run lint
npx tsc --noEmit
```

Run `npm run viewer:build` when viewer source changes. Use Expo Go only for flows that do not require local native modules.

## 9. Configuration And Security Notes

- Runtime variables use `EXPO_PUBLIC_*`; real-device API URLs must not use localhost.
- Default API and WebSocket endpoints are defined in `api/env.ts` and mirrored in `.env.example`/EAS profiles.
- `app.config.js` adds WeChat scheme and iOS associated domains, and removes `expo-wechat` in Expo Go.
- `app.json` enables the new architecture, typed routes, React Compiler, portrait orientation, and cleartext traffic for Android development compatibility.
- `eas.json` currently contains Ali one-tap auth codes directly. Move them to EAS Secrets or controlled local environment and assess history exposure; do not copy their values into docs, logs, issues, or prompts.
- Debug logging must pass through the redaction helpers in `api/debug-log.ts`.
- Do not commit private signing material or `.env.*.local` files.
- Local release packages can be published to PGYER through `npm run pgyer:publish`; the script selects the latest `tmp/local-builds/*.apk` and `tmp/local-ios-builds/keaiji-preview-ipa.ipa`, reads `PGYER_API_KEY` only from the local environment, and waits for the publish result.

## 10. Known Risks And Current Limits

- Domain regression tests use node --test; native and visual regressions still require explicit device checks.
- The HelloAGENTS wiki is mostly dated 2026-06-02 and is not current enough to be used alone.
- Historical factory TIFF/composite code remains for compatibility; current factory composition is owned by the management backend.
- Cutout, text, and sticker infrastructure exists but is hidden from the current editor product UI.
- Preview sessions are memory-only.
- The 3D stack crosses React Native, WebView, generated JS, Three.js, binary GLB assets, and model mesh naming.
- Low-end device heuristics are coarse and should be changed only with real-device evidence.
- Network monitor probes third-party sites and is diagnostic-only; keep it disabled in production unless explicitly needed.

## 11. Handoff Checklist

Before implementing a bug fix or requirement:

1. Read `AGENTS.md`, `docs/项目说明文档.md`, and `docs/页面与组件分层说明.md`.
2. Inspect `git status` and preserve unrelated worktree changes.
3. Identify the owning layer, upstream producer, downstream consumers, persistence, and native/generated boundaries.
4. Write down the business invariants and regression rows affected by the change.
5. Reuse existing repositories, helpers, components, and locks.
6. Implement the smallest coherent change; avoid route-level business logic or duplicate repositories.
7. Run lint and TypeScript, then complete domain-specific manual regression.
8. Update these documents whenever the code changes architecture, flows, invariants, commands, or current limitations.

S7-A 当前接手入口为 features/diy/document/mapping.ts：DiyDocument.exports 是导出、印刷图和工厂合成结果的唯一运行时契约，由 storage 在读取现有 JSON 后调用 toDiyDocument、写 JSON 前调用 fromDiyDocument；DiyDraft 是嵌套文档的类型别名。订单确认、订单仓储、工厂合成和导出文件生命周期已通过该边界接入；不要在新消费者中直接复制平铺字段清单。DIY 任务、回退边界和验证证据按 [DIY 步骤入口](./diy-rebuild/ui-operation-steps.md) 读取。
# DIY 文字缺陷修复验证（2026-10-16）

- 修复正式工作区 iOS 输入更新重复聚焦，以及点击编辑区结束输入；修复含空格的数字/英文/中文混排长片段突破宽度预算。未修改原生模块，无需重建 Dev Client。
- 文本框缩放保留 layoutLines，只相对稳定的 textBaseWidth/textBaseHeight 更新独立 textScale；基础 fontSize 不再在连续手势中累积缩小，RN/SVG/可变字体渲染统一读取缩放后的字号。旧草稿缺少基准时加载会重置到当前文本框尺寸。
- 已执行：`node --test features/diy/document/text-layout.test.mjs features/diy/document/commands.test.mjs components/screens/craft/diy/workspace/text/text-keyboard-input.test.mjs`，以及编辑器、SVG 和导出生命周期回归；`npx tsc --noEmit` 通过；`npm run lint` 0 error、19 条原有 warning。
- 未验证：iOS/Android 实际键盘、多行点击收起、字体实际绘制、保存重开与预览/印刷图，以及访客/短信登录回跳。当前会话没有技能要求的 Computer Use UI 交互工具，自动测试不代表设备验收通过。

### DIY 保存耗时优化（2026-10-16）

普通保存已从高清印刷导出分离，使用独立展示纹理（长边上限 1536px）；高清图仅在提交制作生成。首页预览兼容新展示图与旧印刷图；首页无高清图的提交经登录回跳进入工作区单次自动导出。展示快照进一步复用持久化素材预览，正式印刷仍取原图；新增抠图解码与素材来源计时。

已连接用户指定真机 `2509FPN0BC`：设备原有日志两次慢保存约 9.6s、持久化约 42ms，缓存命中后约 1.6～2s；新增计时测得 1024px 抠图 Alpha 解码约 1.24s。新路径已有一次 2.539s 成功日志，但首次观测因开关控制引导/后台切换取消，尚无受控冷/热对照，不能宣称首次慢保存已解决。自动回归 248 项通过，TypeScript 通过，lint 0 error / 19 条现有 warning。双平台模拟器、访客/短信登录、首页 3D 和完整高清提交仍需补测。具体修改、日志口径及下一步见 [保存耗时专项](./diy-rebuild/save-latency.md) 和 [当日交接](./daily-reports/2026-10-16-DIY保存优化交接.md)。当前代码未提交、未推送。

### DIY 保存真机续测（2026-10-19，更新以上结论）

按用户要求仅使用定向 ADB 操作 `2509FPN0BC`（`7f4e5881`），不再读取会触发系统设置引导的 UI 层级。描边 PNG 改为原生最长 512px 计算副本 + 协作分片解码/扫描，RN 导出新增实际描边提交就绪门禁，印刷图片仍用原图。中间版本大图解码 17.7s 造成高清就绪超时，是新增缩图的直接依据。

同一已有双层草稿连续保存三次 1800/1769/1875ms，中位数 1800ms；重启后首次保存已测 1937/1876/1930ms，中位数 1930ms（页面素材已准备，磁盘缓存保留）。1876ms 批次写盘 44ms，主要等待为三次截图和画布切换。首页非空缩略图、双层重开和可见橙色描边已目视检查；完整单/双层 E2E、导入新素材立即保存、iOS/模拟器、登录回跳、首页 3D 和工厂质量仍需补测。

高清提交一次完成并进入订单确认，截图阶段 12.131s、双层 PNG 均为 1742×3586；实际合成文件检查发现 SVG 展示模式漏等描边，随后补齐按实际预览/翻转 URI 等待描边提交的门禁及回归测试。自动回归 255 项通过，TypeScript 通过，lint 0 error / 19 条现有 warning。后续优先评估按场景版本签名复用未变成图，再考虑批次内复用隐藏画布；尚未实施。详见 [专项记录](./diy-rebuild/save-latency.md)。不提交、不推送。

补齐门禁后的重启复测：高清导出 14.275s，一次进入订单确认，读回实际合成图确认描边完整，双层印刷 PNG 仍为 1742×3586；前一批 12.131s 漏等描边，不能列作最终质量通过基准。未创建/支付订单。续测交接见 [2026-10-19 日报](./daily-reports/2026-10-19-DIY保存优化续测.md)。

随后普通保存 1915ms，读回文件发现镜头遮罩被截在 Android `Image` 默认淡入中间帧；对底图/镜头模板设 `fadeDuration={0}` 后再测 1746ms、写盘 36ms，实际 PNG 中镜头遮罩与描边完整。255 项回归、TypeScript 和 lint 均在最后改动后重跑通过。此前三次连续/三次重启数据属于这两项成图修正前，最终版未重做三组基准；关闭模板淡入后未再次跑高清提交或 iOS。


### DIY 总览 / 提交 / 支付上传交接（2026-10-19 后续，更新早间待办）

已完成当前草稿实际资源预热和导航持有权移交、总览同版本纹理/恢复占位、制作文件整组版本复用、Android 编码前目标像素与 PNG 头校验、提交阶段全工作区 loading、支付后两路并发上传与成功项原子绑定复用。schema 仍为 v3；视觉变更/商品变化清除失效成图及绑定，复制不继承。渲染签名规范键顺序且只取被引用素材，完整快照门禁保持。未改原生/API/viewer，不需重建 Dev Client。

核心接手文件：DIY export/snapshot.ts、png-size.ts，image/draft-preview-warmup.ts，draft/storage.ts 的 updatePersistedDiyDraft，订单 print-image-upload.ts；页面只编排预热、占位、实际阶段和导航。提交制作仅本地生成/保存；立即支付才上传展示合成图与设计 PNG、复用/创建订单并拉起微信，不重新截图。新流程无 App 工厂合成。

指定 Android 2509FPN0BC / ADB 7f4e5881：最终连续重复提交 257/245/245ms；重启保留磁盘文件 195/195/267ms（排除约 6.9～10s Dev Client 启动）；缺前景文件整组重建 6986/7585/8736ms。文字移动保存后旧印刷字段/版本已失效，恢复位置重新提交 7361ms，两张 1886×3902 PNG 与目标一致；已有单层补齐版本 3361ms，1742×3586。首次双层生成仍约 7～11s，主要是资源/高清截图/PNG 编码。不能把缓存命中成绩当作首次或完整冷启动耗时。

279 项相关回归、TypeScript 通过；lint 0 error / 19 条现有 warning，git diff --check 通过。未创建/支付订单，上传部分由自动回归验证并发/重试/账号与草稿门禁。工具缺少 Computer Use，且用户要求 Android ADB，未运行 iOS/Simulator、访客/短信登录、Release、完整编辑 E2E、首页 3D 与工厂质量验收。impact-report.sh 缺失，人工梳理跨领域影响。按场景局部复用、隐藏画布批次复用仍未实施。

完整原因、测量口径和脱敏占位截图见 [保存/提交专项](./diy-rebuild/save-latency.md)；当日记录见 [续测日报](./daily-reports/2026-10-19-DIY保存优化续测.md)。保留已有暂存区，不提交、不推送。


### 首页提交制作留在首页（2026-10-20）

首页不再为生成高清制作文件跳转 DIY 总览，改由工作区 submit/home-draft-submit.tsx 组合现有 useWorkspaceSubmit、useDiyExport 与 WorkspaceExportCanvas；草稿/字体加载、阶段 loading、缺前景确认均在首页承接。取消或失败卸载事务并解除锁，成功才进入订单确认；访客登录回首页消费一次 submitOnReady 意图。既有编辑器自动提交入口保留。未改存储键、schema、API、原生或 viewer；提交仍只导出保存，不创建/支付订单。

提交/工作区/导出队列与重试回归 36 项通过，TypeScript 通过，lint 0 error / 19 条原有 warning。impact-report.sh 缺失，影响按首页→草稿加载→导出→订单确认人工追踪。当前会话无技能要求的 mcp__node_repl__js，未进行 iOS/Android Simulator、访客/短信登录或实际截图验收；需补测首页 loading、缺前景取消/确认、单/双层导出和登录回跳。保留既有改动与暂存区，未提交或推送。
