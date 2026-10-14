# Keaiji App Handoff Map

2026-10-14 S7-D/H4 素材失败清理：assets.ts 清理部分复制失败目标，按草稿 JSON 的素材 ID/URI 保护已提交文件；JSON 写入失败回收本次新原图/预览，索引失败或引用读取失败保留文件。导入/抠图确认只在 JSON 实际包含新素材时返回成功，删除/清空后的晚到导入返回 null 并回收新文件。cutout.ts 在待确认流程结束时回收上传源和未提交结果；cutout-service.ts 在上传结束后释放本次全部压缩临时图。取消待确认素材先保存引用再清文件；JSON 失败保留原引用/文件供重试，仅索引失败且 JSON 已移除引用仍清理文件。192 项自动回归、TypeScript 通过，lint 0 错误/19 项既有警告；454 个源文件无旧领域外部引入。v3 schema/键、UI、订单/工厂/3D/原生配置不变。ADB 当前无连接设备，本批未改辅助设置、未完成新增真机验证；Simulator 缺 Computer Use/node_repl，未执行。裁剪页临时输出、强杀后遗留文件、会话内移除素材即时释放、并发编辑快照覆盖及双端全验收仍待治理。

2026-10-14 S7-C 删除并发：draft/storage.ts 在删除入口封锁旧快照，重复删除共享任务，等待同草稿保存排空后清理文件/索引/激活态；共享索引读改写串行，避免覆盖其他草稿的新保存；全量清空等待索引尾任务。draft/files.ts 的 Web 删除返回可等待 Promise，失败可重试。181 项自动回归、TypeScript 通过，lint 0 错误/19 项既有警告；454 个源文件无旧领域外部引入。不改存储键/schema、订单/工厂/原生配置。单草稿删除代码已接入，失败素材孤儿文件仍留 D/H4。安卓 2509FPN0BC 专项通过：新建测试草稿删除后目录清理、切回剩余设计、刷新不复活、另一草稿可切换；系统开关控制经授权临时关闭后已恢复。证据见 docs/diy-rebuild/evidence/2026-10-14-android-draft-delete/。设备精确并发、最后草稿删除、iOS 与完整四组合/游客短信路线未验。

2026-10-14 S7-H4 持久素材预览：DiyDraftAsset 新增可选 previewUri，native 导入普通图/抠图结果时复用长边 1024 PNG 生成规则，将大图预览复制至当前草稿 assets/<assetId>_preview.png；小图、Web、生成/复制失败保留原图回退。保存重开按当前草稿目录恢复预览，缺失则丢弃字段；复制草稿生成独立预览副本，复制失败不借用源草稿路径；删除素材/草稿及待确认抠图临时素材同时清理其副本。工作区总览、精调、图层缩略图使用 canvasAssetUriMap，抠图和唯一隐藏截图仍使用原图，提交/印刷/工厂/订单规则不变。代码已接入；双端四组合、大图翻转、高清像素及性能待设备验收。

2026-10-14 S7-H4 变体会话清理：features/diy/image/canvas-variant-cache.ts 统一普通预览与翻转的 Promise/尺寸缓存、原生串行队列和派生 PNG 所有权；components/diy-canvas/use-canvas-resources.ts 在挂载时获取、卸载时释放。最后宿主释放后清理，微任务确认兼容 effect 重放与同帧总览/精调切换；晚到结果删除、过期排队任务拒绝，旧失败不删除新会话缓存。只删除生成的本地文件，原图/公共模板不归其所有，web 只清内存；预解码失败也清派生图。普通预览长边 1024、翻转 1536、PNG Alpha 和高清 RN 原图导出不变，无持久化/API/native/Viewer bundle 变更。169 项相关自动回归通过（新增 7 项），TypeScript 通过，lint 0 错误/19 项既有警告，旧领域外部引入检查 452 个源文件/0 条。缺 Computer Use/node_repl，双端四组合、游客/短信、高清像素和峰值内存待验；H4 持久 previewUri、原图文件字节生命周期及会话内移除素材即时释放仍待后续实现。

2026-10-14 DIY 场景预览/首次加载修复：总览与精调统一传当前 activeScene，双层背景只显示背景，前景保留双层叠加；平面降级同场景。画布资源 Hook 预热双场景当前可见素材及实际翻转版本，复用既有串行缓存；SVG 副本就绪纳入宿主 ready。按用户反馈已移除首次准备遮罩及“正在加载设计”提示，保留预热与截图就绪门禁；透明高清 RN 分支不等待低清预览。未改存储字段、原图印刷输出、首页/订单映射及通用 3D 首帧链路。双端交互与耗时待验：当前无 Computer Use/node_repl。

2026-10-14 S7-H2/H3：唯一隐藏画布队列增加后台/卸载代次、ready 挂载隔离和 native 超时尾任务排空；自动/手动/提交共用会话写入队列，导出签名检查延伸到写盘前，写盘中编辑则补写最新草稿并拒绝旧回填。预览改为独立画质上限纹理，双层精调背景只取背景；准备期间锁触摸，失败不降级旧保存图，临时图由内存 session 持有并在离页释放。首页/订单仍复用持久印刷图，存储键/工厂算法/3D Runtime 不变。实现与边界见 docs/diy-rebuild/steps/s7-export-preview.md；双端像素/交互/性能及游客短信路线待设备验收，当前缺 Computer Use/node_repl。

2026-10-14 S7-H1 首批：features/diy/export/snapshot.ts 固定整组导出的草稿深拷贝、原图 URI、工艺模式与截图顺序；工作区唯一队列在任务开始时取输入，合成/背景/前景共用同一快照，总览与精调隐藏画布不再读实时素材 map。截图返回前按商品/场景/素材签名拒绝过期结果，保存时间/派生成图变化不误伤。136 项相关回归、TypeScript/diff 通过，lint 0 错误/19 项既有警告。版本门禁止于截图返回，写盘交错与晚到回填、preview/print 解耦、SVG 导出及双端设备验收仍待完成；缺少 Computer Use/node_repl，未运行 Simulator。

2026-10-13 S7-G4 继续归位：描边、字体绘制及透明度滑块实际迁入 diy-canvas/cutout-outline.tsx、variable-font-text.tsx、opacity-slider.tsx，正式消费者直连，旧入口仅兼容。三组件去注释完整 AST 一致；130 项相关回归、TypeScript/diff 通过，lint 0 错误/19 项既有警告；442 个源文件旧领域引入为 0。完整真机回归后置，本轮无 Simulator 交互；G 的 SVG 命中与透明导出统一尚未实施。

2026-10-13 S7-G4：主画布实现迁入 components/diy-canvas/canvas.tsx，正式精调/总览/隐藏导出直接接入；旧入口仅兼容历史消费者，待 I 删除。迁移前后去 import/注释的 AST 一致，未变更原生树/渲染算法。用户明确继续 G/H，A–F 遗留后置，整体完成后由测试人员完整回归；本轮未交付 C 改动已撤回。

2026-10-13 3D 预览描边专项：iOS 原始 PNG 已含宽半透明色带，RN 描边空 View 设置 overflow:hidden 后新 PNG 同区 alpha 64/32/23 → 0/0/0，用户确认 iOS 3D 页正常。Android 实图发现上下/左右描边露出量不同；RN 矩形边框改为完整外扩，与 SVG 内缘一致，图片/抠图先按逻辑比例适配再整体映射 X/Y 导出比例，避免 contain 新增留白。新增生产组件回归，126 项相关回归、TypeScript 通过，lint 0 错误/19 项既有警告。Android 修复后像素与双端保存重开待验；未改 3D Runtime/native/订单，证据与边界见 docs/diy-rebuild/steps/s7-export-preview.md。

2026-10-13 位置回退与首次多图闪烁后续：上一批局部 started 标志被 Babel worklet 转换按初值捕获，结束回调无法提交；即使 runOnJS(true)，自动转换仍影响 JS 回调闭包。六类识别器改用 event.oldState === State.ACTIVE 判断是否拥有事务。手势测试和 editor 组合测试执行生产 worklet Babel 插件，验证双场景图片移动、A→B→A、保存及重载保留位置。可见 SVG 首次等整批预览完成后挂载，不先挂大原图；生成预览后先读取尺寸预解码，二次进入可同步读已完成 URI 缓存。高清 RN 导出仍用原图。125 项相关回归通过，lint 0 错误/19 项既有警告，TypeScript/旧领域引入/diff 检查通过。Android 2509FPN0BC 两图移动及切回位置保留；首入录像经历一次短暂准备空白后图层整体显示，未观察到逐层持续闪烁；不能据单一样本声明所有冷缓存/抠图闪烁消除。Inspector 确认 iPhone 与 Android 加载本轮代码；iOS 交互、双端完整导出与冷启动持续性能仍待验证。

2026-10-13 DIY S7-G RN 元素与浮层迁移：canvas-native-element.tsx 持有实际原图绘制，canvas-selection-overlay.tsx/selection-types.ts/use-canvas-selection-gestures.ts 分别持有布局、契约和真实手势会话。缩放依赖收窄到算法类型，点击依赖收窄到能力开关，最新目标/回调继续从原有 ref 读取；保留常驻原生树、算法、末次 flush 和唯一手势事务。四项新增回归使相关测试达到 115 项，TypeScript/旧领域引入检查通过，lint 0 错误/19 项既有警告；RN 绘制函数、比较器和浮层 JSX 去注释 AST 对照一致。ADB 无设备且无 Computer Use/node_repl，未补双端交互或性能验收。G 的 SVG 命中 variant/fallback、透明导出统一与四组合门禁，以及 A–F 遗留、H/I 仍待完成。

2026-10-13 DIY S7-G SVG 拆分：绘制面迁入 components/diy-canvas/canvas-svg-layers.tsx，单元素实现迁入 canvas-svg-element.tsx，通过 memo 和当前元素 URI 边界隔离其他图层更新，保留局部刷新 key、裁剪/镜像/层序和 RN 高清导出。新增四项回归，相关测试 111 项通过，TypeScript/旧领域引入检查通过，lint 0 错误/19 项既有警告；迁移前后 12 种输入的 JS 形状树一致。无 ADB 设备及 Computer Use/node_repl，未执行双端交互/帧性能/像素对照。RN 元素/浮层内部迁移、SVG 命中 variant/fallback 与透明导出统一仍待完成。

2026-10-13 DIY S7-G 后续拆分：RN 原图绘制/磁环排序/越界副本实际迁入 components/diy-canvas/canvas-native-layers.tsx，原生命中/常驻选中浮层宿主迁入 canvas-interaction-layer.tsx。保持原生树结构、双端命中时机、手势事务和高清导出原图契约。新增六项组件回归，相关测试 107 项通过；TypeScript、旧领域引入检查通过，lint 0 错误/19 项既有警告。iPhone/Android 24115RA8EC 确认加载新组件；本批无新的设备交互证据，SVG 绘制器/元素/浮层内部迁移、SVG 命中 variant/fallback、透明导出统一和双端四组合验收仍待完成。

2026-10-13 DIY S7-G 按优先级收窄画布：资源管理实际拆至 components/diy-canvas/use-canvas-resources.ts；RN/SVG、越界副本与选中框共用临时显示规则；混合命中顺序归 features/diy/document/queries.ts。常驻原生命中与高清 RN 导出保留，仅清理不可达 MaskedView 分支。新增七项回归，DIY 共 101 项通过，lint/TypeScript 通过；完整组件迁移、SVG 命中 variant/fallback、透明导出统一及双端四组合视觉验收仍待完成。

2026-10-13 DIY S7-G：双端首次拖动阻塞治理将线稿 PNG 解压、Alpha 提取与几何扫描改为宏任务分片；画布等缓存完成后仅解析最终 URI，SVG 翻转变体接线已补至 iOS。透明导出仍为 RN 路径，统一命中 variant 与完整四组合验收未完成。详见 [S7-G](./diy-rebuild/steps/s7-svg-canvas.md)，不要将当前接入视为完整 SVG 替换。

2026-10-13 iOS 两图快速切换：移除选中图片时的三种翻转预生成，按实际翻转请求及稳定内容签名准备资源，相同结果不重复写状态。新增两项资源请求/effect 回归，DIY 测试合计 90 项通过；iPhone 已加载本轮代码，连续 A→B→A 拖动及翻转/保存仍待真机视觉复测，不能据此宣布卡顿已消除。

2026-10-13 双端翻转后续治理：可见 SVG 翻转 PNG 长边限制为 1536、原生任务串行且同变体共享，移除翻转时整棵 SVG 的重新挂载，保留图层局部刷新保护。高清 RN 导出继续使用原图。新增四项回归后共 94 项通过，lint/TypeScript 通过；iPhone/Android `24115RA8EC` Inspector 确认代码加载。连续翻转、抠图描边、保存重开与高清导出仍待双端视觉复测，H4 完整变体契约尚未交付。

> 中文接收方交接主文档：[接收方交接文档.md](./接收方交接文档.md)。本文件保留为快速架构地图；外部依赖、构建、接收清单和当前工作区说明以主文档为准。

> Last updated: 2026-07-15
> Verified against commit: `f97b62c`
> Purpose: give a new developer or coding agent the shortest reliable path to the current architecture, business invariants, change hotspots, and regression scope.

Order cancellation invariant: cancelling or failing to launch the WeChat payment sheet may preserve `pending-payment` only inside the payment-return handoff. An explicit order cancellation must clear that guard and confirm the refreshed server response; `orderStatus=5` is `cancelled`, and list/detail actions must derive from that server status without an optimistic local cancellation state.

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
  -> order confirmation + background TIFF generation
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

当前任务从 [DIY 步骤入口](./diy-rebuild/ui-operation-steps.md) 按需阅读；A–F 遗留见 [领域任务](./diy-rebuild/steps/s7-domain-refactor.md)。下列 2026-10-10 记录与紧随其后的英文段落是 UI-first 历史基线，其中“领域/v3 未实施、24 层”已被后续 S7 交付取代，不代表当前待办。当前验证命令见 [统一验收](./diy-rebuild/verification.md)。

2026-10-10 S6 A–F 已接线：export/ 唯一截图队列及重试取消、save/ 保存事务及 AppState 检查点、navigation/ 预览与精调/离开/Android 返回、submit/ 提交与缺前景确认。页面仍持共享 submitting/leaving/fineEditorConfirming，注入同一旧领域命令；无 loading 保存不受手动锁限制，未增加全局互斥。index.logic.ts 从 1173 降到 762 行。新增旧预览 token 锁隔离、检查点执行前门禁/任务取消及代次守卫、提交同帧防重/卸载停止后续操作与重试等待期取消，保留预览已保存图降级；不可撤销已开始的截图/持久化。66 项测试、TypeScript 通过、Lint 0 错误/19 既有警告，diff 检查通过。完整命令须含 export/save/navigation/submit 子目录测试，统一见 diy-rebuild/steps/s1-s6-ui-migration.md 第 11 节；S5 留痕见 9.1。缺 Computer Use/node_repl，双端设备/保存重开/游客与短信回跳未验收，不宣称性能改善，设备验收后再进入 S7。

2026-10-10 本批收窄：底部工具区/隐藏导出画布与串行截图分别迁入 FineEditorToolbar、WorkspaceExportCanvas、useDiyExport；保存/导航锁仍在主逻辑，S6 未全部完成。字体恢复改用草稿/字体集合依赖，避免移动/改色重复刷新；共享画布修复选中图片浮层挡住置顶文字的命中层级。新工作区只保留当前图片接口抠图，旧图库接线删除；旧领域/仓储/API 消费者随 S7/D4 清理。28 项测试、TypeScript 通过，Lint 0 错误/19 既有警告；无 Computer Use，双端重叠选中、截图和登录回跳待设备验收。性能债优先级、准确回退与剩余边界见 diy-rebuild/steps/s1-s6-ui-migration.md 第 10 节。

2026-10-10 首批代码交付：S4 transform/layers 操作 Hook 已接线；S5 text/outline/cutout 实际 UI/Hook 已迁入 workspace 新目录，原 UI/事件保持，字体数据经 index.api.ts，预览派生归功能 Hook。跨功能协调仍在主逻辑，旧领域/画布未换，设备验收待完成。撤销/重做无消费者，不再列历史回归能力；D3 在旧 diy-editor 领域重构时删除历史栈/方法/图标，保留手势事务和草稿提交。详见 diy-rebuild/steps/s1-s6-ui-migration.md 第 9 节及 D3。

2026-10-10 任务细化（尚未实现）：S4-A/B/C 收口变换、图层操作与历史回归；S5-A/B/C 分别迁移文字、描边、选中图片抠图，共用旧领域状态。贴纸已明确废弃，D1 清理专用入口/死代码，D2 随 S7 删除 v2 类型及渲染/导出消费分支，不清设备数据。来源、边界、验证与回退见 docs/diy-rebuild/steps/s1-s6-ui-migration.md 第 8 节。

2026-10-10 S4 进度：图层面板 UI 已迁入 workspace/components/layers-panel.tsx，操作与画布保持旧实现；6 项迁移检查、TypeScript 通过，Lint 0 错误/19 个既有警告。基础编辑拆分和设备 UI 验收仍待完成，S5 在 S4 完成后启动。精确回退及验收范围见 docs/diy-rebuild/steps/s1-s6-ui-migration.md 第 7 节。

2026-10-10 更新：UI-first S1/S2 与 S3 裁剪子批次代码已迁移。craft 导出将 `/diy-editor` 与 `/design-preview` 接到新 `components/screens/craft/diy/` 的分层页面；工作区已迁入新 workspace/index.tsx、index.logic.ts 和局部 UI；旧领域 Hook、画布、未迁移操作组件、会话与 v2 存储暂时复用，裁剪页已迁入 image-crop/index.* 与局部舞台并切正式导出（图片面板/选图操作仍待迁）。用户已允许过渡期旧依赖与逐页正式路由切换。分步状态、设备验证限制和精确回退导出见 `docs/diy-rebuild/steps/s1-s6-ui-migration.md`。领域/画布替换与删除门禁仍有效。

The UI-first S1 entry and design-preview pages now exist under `components/screens/craft/diy/` and are used by the original routes. S2 now uses the new workspace view/logic split. S3 now uses the new image-crop view/logic/API/type split, while its legacy screen is retained for rollback. The legacy canvas, operation components, and `features/diy-editor/**` remain in use during the transition. `features/diy/**`, isolated v3 storage keys, and `diy-documents-v3/` are still unimplemented target architecture. The current shared element budget is 24; the confirmed rebuild target is 20. The old DIY UI and operation flow are the acceptance baseline; this refactor does not redesign the page. Every target page directory must contain `index.tsx`, `index.logic.ts`, `index.api.ts`, `index.type.ts`, and `components/`, including a narrow `index.api.ts` when no remote API is currently needed. Delete the legacy implementation only after feature parity, all consumer imports are migrated, order/factory contracts are checked, and manual iOS/Android UI and functional acceptance passes; do not retain legacy-path re-exports. Automated tests are supporting evidence, not the final acceptance decision.

Target primary files (not implemented yet):

- `components/screens/craft/diy/**`
- `features/diy/**`

Current primary files:

- `components/screens/craft/diy-editor-screen.tsx`
- `components/screens/craft/single-layer-diy-editor-screen.tsx`
- `components/screens/craft/dual-layer-diy-editor-screen.tsx`
- `components/screens/craft/diy-editor-workspace.tsx`
- `components/diy-editor/**`
- `features/diy-editor/use-diy-editor.ts`
- `features/diy-editor/repository.ts`
- `features/diy-editor/types.ts`

Flow:

```text
DiyEditorScreen
  -> useDiyEditor / resolveDiyDraftSession
  -> choose single or dual mode from draft.product.craftMode
  -> DiyEditorWorkspace
     -> canvas and gesture transformations
     -> image crop/import and layer operations
     -> overview, upload source sheet, and 360°View entry
     -> fine editor with scale/rotate ruler and layer actions
     -> image crop/import returns directly to the fine editor
     -> submitDraft: save exported images and replace to order confirmation
```

Current product exposure differs from the underlying data model:

- Model/panels/repository support image, cutout, text, sticker, and layers.
- The visible toolbar currently exposes only image and layers.
- `HIDDEN_DIY_TOOL_KEYS` also blocks cutout, text, and sticker entry paths. Ordinary image import skips the crop route and first copies the result into the draft directory so iOS and Android use the same app-owned URI.

Re-enabling a hidden tool requires end-to-end regression of panel state, persistence, canvas rendering, export, reload, and order preview. Changing only the toolbar array is incomplete.

Export rules:

- Single mode requires `printImg1Uri`.
- Dual mode requires `printImg1Uri` and `printImg2Uri`.
- 编辑内容变更只更新图层状态；保存、退出、预览、提交和前后台恢复时才生成新的合成图和打印图。总览页“提交制作”会在有限等待与重试后直接 replace 到 `/order-confirm`，成功、重试耗尽和失败均结束当前状态，不允许无限停留在“正在生成”。
- 精调页确认本身也是导出保存边界：必须在返回总览前写入版本化 `renderedPreviewUri` 与单/双层打印图。Android 硬件返回键必须复用页面返回流程，不能直接弹出路由；首页第 3 步仅显示最终合成图，不使用原始素材兜底。
- 双层总览按背景图/前景图页签推进；当前页签为空才显示上传按钮。精调页显示 `modelDrawImg`，并解析其轮廓像素来拟合壳体内侧裁剪几何；带磁吸规格会将机型的 `modelRingImg` 作为不可编辑层放在背景和前景设计图之间，首页与编辑页 360°View 均把磁环作为独立纹理交给共享 Viewer 合成，印刷图不包含磁环。首页、订单和导出使用 `modelImg + modelEditImg + 背景/前景设计图`，线稿不作为最终合成内容。`modelImg`、`modelDrawImg`、`modelEditImg` 和 `modelRingImg` 必须统一映射到 `230 x 474` 逻辑画布，不能分别按原图宽高比 `contain`，否则不同导出尺寸会造成精调边界和最终合成错位。
- Preview texture mapping differs when dual mode has only background content versus both scenes.
- Draft changes that affect the final image must invalidate stale preview, print, and factory TIFF state.
- Background and foreground share a `20`-element total performance budget. Image/cutout/text insertion and duplication are blocked at the budget with a visible prompt; deletion, dragging, transforms, layer ordering, save, preview, back, and draft switching remain available. The repository repeats the check at the crop/import boundary so concurrent returns cannot bypass it.
- DIY 图层数组是唯一顺序事实，数组从底到顶排列；上移、下移、置顶、置底直接调整数组顺序，不使用领域 `zIndex`。总览画布和精调页共用同一套元素坐标、变换和渲染组件，避免重复原生节点导致排序后闪烁、隐藏或选中框与图片脱离。

The editor's overflow layer interaction is bounded by the middle workspace: enlarged images and selection handles remain usable outside the phone-case outline but must not draw over or intercept the header, toolbar, or footer. Design preview must unmount its native 3D WebView before popping the route so the returned editor cannot inherit a stale native touch surface.

The local draft index preserves workspace creation order. Saving an existing draft updates its index item in place; creating a current-device or manually selected-device draft appends it to the end, while `activeDraftId` controls selection without moving the tab to the front.

Android fine editing, DIY overview, and composite capture do not use `MaskedView` for dynamic artwork. A single `react-native-svg` surface owns the case alpha mask, all background/foreground artwork transforms, and the selected artwork's 30% overflow preview, so Fabric image decoding or selection updates cannot desynchronize separate native drawing hosts. Fine editing decodes the `modelDrawImg` PNG once per URI and fits the inner straight edges and corner radius from its lower outline; the 100% artwork is intersected with that per-model inner geometry and the `modelImg` alpha mask, while an inverse inner-rounded mask keeps only the selected artwork outside that geometry at 30%. Do not restore a fixed logical-canvas corner radius or a separate React Native image for overflow preview. A discrete horizontal/vertical flip must atomically commit any pending rotation/scale override into the same draft transform before toggling the flip bit; otherwise the overlay, SVG artwork, overview, and export can diverge. Element geometry and artwork reflection are separate transforms: the outer bounds own `x`, `y`, `width`, `height`, and the persisted positive rotation around their center, while only the inner artwork is mirrored. The selection frame always uses that same persisted rotation and never negates it for a single-axis flip. Android image, cutout, and sticker flips are pre-baked into cached PNG variants, and the SVG receives the resolved asset without a negative image scale; this avoids stale or duplicated native SVG textures after a rotated layer is flipped. Every export operation must bind its hidden canvas to the synchronous latest-draft snapshot captured at invocation time and wait for all requested flip variants before capture, rather than using the workspace component's possibly stale render closure or previous texture; this protects rapid flip-then-confirm actions from exporting the previous frame.

Both fine-editor rotation controls allow continuous circular gestures, while the displayed and persisted angle is normalized to `0–360°` on every update.

The hidden export canvas is a sibling of the clipped interactive viewport, not its child. Dual-layer submit closes the confirmation Sheet first, then captures composite/background/foreground outputs with a native timeout; moving the export host under an `overflow: hidden` ancestor can stall `captureRef`.

The authored-model and stage lighting profile is Neutral tone mapping, exposure `0.72`, environment intensity `0.30`, ambient light `0.25`, key light `0.35`, and fill light `0.06`. DIY mapped previews use the separate ACES profile.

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
     -> background factory TIFF job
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

DIY drafts are device-local and survive logout/login. The repository reads only the current device-level index, uses schema v2 as the sole shape, and clears incompatible development drafts/images once without migrating legacy structures. Order confirmation re-checks auth and reloads its draft/order snapshot whenever the screen regains focus.

The factory TIFF template is currently only `17PROMAX`: 2367 x 5000, 600 DPI, CMYK. The feature layer de-duplicates in-flight jobs by draft ID and persists status/URI/template/error on the draft. The native module is unavailable in Expo Go and web.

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
| Draft index | `features/diy-editor/repository.ts` | Device-local AsyncStorage `@keaiji/diy-draft-index` |
| Active draft | `features/diy-editor/repository.ts` | Device-local AsyncStorage `@keaiji/diy-active-draft-id` |
| Draft assets/body | `features/diy-editor/repository.ts` | FileSystem `diy-drafts/` + storage fallback |
| Orders | `features/order/repository.ts` | Remote API + scoped `order.records.v1:<scope>` cache |
| Model/texture cache | `features/app-cache/model-cache.ts` | FileSystem document cache |
| Preview route payload | `features/diy/preview/session.ts` | In-memory map only; route passes short `sessionId` |
| Launch gates | `LaunchScreen` / `use-launch-gates.ts` | AsyncStorage |
| Recognition animation | `features/home-entry-animation/repository.ts` | AsyncStorage + module-level decision promise |
| Factory TIFF | `features/factory-tiff` | cache file + draft status fields |

账号注销为最终操作：倒计时确认后调用 `/userOff`，成功后清理 auth token、账号快照、订单缓存、DIY 草稿索引与 `diy-drafts/`，再替换到登录页。模型/纹理缓存、启动协议和机型识别动画属于设备级缓存，不随账号注销清理；后端当前不再提供取消注销接口。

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
| Draft persistence | `features/diy-editor/repository.ts` | types, schema version, file-system helpers, callers |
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

- No automated test suite exists; native and visual regressions require explicit device checks.
- The HelloAGENTS wiki is mostly dated 2026-06-02 and is not current enough to be used alone.
- Only one factory TIFF template is configured, despite the product supporting multiple phone models.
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

## DIY S7 存储拆分交接（2026-10-12）

后续修改草稿读写从 features/diy/draft/storage.ts 开始；图片素材在 assets.ts，抠图服务/确认在 cutout-service.ts / cutout.ts，产品会话在 session.ts，原生文件与导出恢复在 files.ts / rendered-images.ts。外部入口是 draft/index.ts，内部依赖具体模块；不要重新增加 storage-core.ts 转发。注释说明副作用、写回顺序、快照补齐例外及失败回退。

新增 node --test features/diy/draft/storage.test.mjs，运行生产模块并替换原生/存储/API 边界，覆盖导入重开、复制引用、抠图确认/取消/过期目标、产品资源刷新、保存失败重试、全量清空晚到写入及登录门禁。不替代真实文件系统、触摸与网络验收。当前无 Computer Use/node_repl，双端四组合、后台恢复、游客/短信回跳与实际成图尚未验收。scripts/impact-report.sh 缺失，使用调用链和差异检查。A–F 未整体完成，具体遗留见[S7 A–F 任务](./diy-rebuild/steps/s7-domain-refactor.md)。

本轮实际验证：81 项自动用例通过，TypeScript 通过，Lint 0 错误/19 项既有警告，diff 空白检查通过。69 个拆出函数去注释后的参数/返回类型/函数体与拆分前一致，内部运行时导入无环。

同日编辑 Hook 子批次：editor/use-diy-editor.ts 从约 2050 行变为 162 行组合入口，实际状态/操作/生命周期位于 editor/use-editor-* 与 save-lifecycle.ts。完整回归 89 项通过；新增 node --test features/diy/editor/editor.test.mjs，运行实际组合和子 Hook。node scripts/check-diy-legacy-imports.mjs 扫描 417 个源文件，0 条旧领域外部引入；该门禁不覆盖动态拼接路径或设备行为。旧目录未删除，逐文件对照、现存兼容能力、验收与删除顺序见 [旧领域退出清单](./diy-rebuild/legacy-domain-retirement.md)。入口仍调用完整 Hook，历史/贴纸/图库与异步保存交错风险待后续处理，不得标记原 S7-E 全部完成。
