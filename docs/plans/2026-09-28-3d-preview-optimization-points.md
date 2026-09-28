# 3D 模型预览优化点与缺陷清单

> 日期：2026-09-28
> 性质：问题清单 + 实施计划（文档重写，取代同文件的早期草稿）
> 真相源：本仓库当前代码优先于任何历史文档与本文档描述
> 归属范围：`components/case-3d`、`features/case-3d`、`assets/case-3d-viewer`、`features/app-cache/model-cache.ts`、`utils/promise-timeout.ts`、`components/screens/craft/effect-media-stage.tsx`
> 本次不做代码变更，仅梳理问题、优先级与实施路径

## 1. 摘要

本轮目标是把「本地 WebView + Three.js」的 3D 预览链路，从「能用」推进到「加载快、内存稳、失败可解释」。

- **优先级顺序固定**：P0 加载速度与内存/闪退 → P1 正确性与生命周期 → P2 资源与缓存 → P3 画质与自适应。
- **范围**：全链路（单模型设计与详情预览、效果舞台、模型缓存、Viewer bundle、兼容门面）。
- **方法**：先补 P0 分段打点，用数据锁定瓶颈，再按优先级逐项落地。
- **交付规范**：新增/修改的打印信息标题一律中文；重要方法与配置必须补完整中文注释。

### 范围外（只引用，不展开）

以下问题确实影响 3D 预览体验，但归属其他层，本文档只记录入口，不重复描述。实施时以原文为准：

| 问题 | 归属 | 引用 |
| --- | --- | --- |
| 双层 DIY 预览未按当前编辑场景选择图层 | DIY 预览会话组装 | `docs/3d-rebuild/known-issues.md` |
| 设计页点击 360 预览后跳转较慢（跳转前串行截图） | DIY 实时导出与路由时序 | `docs/3d-rebuild/known-issues.md` |
| 360 预览准备期间其他编辑按钮仍可点击 | DIY 页面交互锁 | `docs/3d-rebuild/known-issues.md` |
| `refreshCachedModelUri` 无法失效 okhttp 缓存层 | 模型缓存 / 网络层 | `docs/刀图合成收尾总结与待处理问题.md` |

---

## 2. P0 — 加载速度与内存/闪退（最高优先级）

P0 的判定标准只有一个：**是否让用户等待更久，或是否可能让 App 内存暴涨、闪退**。以下每条都必须先有证据、再有修复。

### 2.1 影响模型加载速度

#### S1 模型下载全局限单并发（高）

- **现象**：所有模型/图片下载共用一条队列，全局同时只允许 1 个下载任务。首屏 `high` 优先级只能插队，不能与已开始的下载并行；`normal` 优先级的首个任务还要额外等 2.5 秒才启动。
- **证据**：`features/app-cache/model-cache.ts` 的 `MAX_CONCURRENT_MODEL_DOWNLOADS = 1`、`runNextModelDownload`、`scheduleNormalModelDownload`。
- **影响**：首屏进入效果页/设计预览时，GLB 与卡片图片互相排队，直接拉长 TTI；弱网下体感最差。
- **修复方向**：并发上限提到 2~3，并区分资源类型（模型 / 图片各自队列或加权）；`high` 必须能抢占而不是排在队尾等待。`inflightModelDownloads` 已按 `kind:uri` 去重，提高并发不会产生重复下载。
- **注意**：提高并发会同步抬高瞬时内存与带宽峰值，必须与 M1/M2 的内存治理一起验证，不能单独上线。

#### S2 每次配置变化都重建 WebView 并重写 710KB HTML（高）

- **现象**：WebView 的 `key` 由 `requestId:revision:hash(config)` 组成，任何 config 变化都整体重建 WebView 与 WebGL 上下文。重建过程包含：对 710KB 级 bundle 做一次全量 FNV 哈希扫描、重新拼接一份含完整 bundle 的 HTML、把该 HTML 写入磁盘、再删除旧文件。
- **证据**：`components/case-3d/case-3d-webview.tsx` 的 `hashString`、`buildHtml`、`runtimeDocumentKey`、`createRuntimeDocument`、`WebView` 的 `key` 属性。
- **影响**：本可用 `update-options` 增量更新的参数（相机、显示模式、画质）走了全量重建路径，既有 JS 侧字符串开销，也有磁盘 I/O 与 WebGL 上下文重建开销。
- **修复方向**：bundle 与 HTML 模板分离缓存，只写轻量 config 文档；非渲染参数走 `case3d:update-options`，不重建 WebView；消除对 `bundleSource` 的每次全量哈希。
- **注意**：这是本清单中改动面最大的一项，且与 M3 强耦合，必须一起做。

#### S3 纹理串行处理且多一次无必要的大文件拷贝（中）

- **现象**：三张纹理在原生侧串行处理（有意为之，避免同时持有多张大图）；但每张都先 `saveAsync` 到临时路径，再 `copyAsync` 复制到会话目录，最后删除临时原件。
- **证据**：`features/case-3d/texture-session.ts` 的 `prepareTexture`。
- **影响**：2048² PNG 的一次多余拷贝，在低端机上会明显拖长纹理准备阶段。
- **修复方向**：直接写入会话目录目标路径，去掉临时文件往返；如 API 限制必须两步，则评估改为 JPEG（照片类）以降低文件体积。

#### S4 Bundle 打包了项目不使用的三条 Loader（低）

- **现象**：Bundle 内含 FBX / OBJ / STL 三条 Loader 及其依赖，项目模型实际统一为 GLB。
- **证据**：`assets/case-3d-viewer/viewer-entry.js` 顶部的 Loader 导入；`scripts/build-phone-case-viewer.js` 为单入口全量打包。
- **影响**：直接抬高 bundle 体积，进而放大 S2 中每次重建的读取与写入成本。
- **修复方向**：按需加载或直接移除未使用 Loader；改动后必须 `npm run viewer:build` 并同步提交 bundle。

#### S5 首帧提交依赖 rAF，退到后台会挂到看门狗超时（中）

- **现象**：`settleVisibleFrame` 通过 `requestAnimationFrame` 等待稳定帧；一旦 Runtime 进入 `paused` 或页面失焦，rAF 被节流或暂停，该 `await` 不会完成，`case3d:model-loaded` 不会上报。
- **证据**：`assets/case-3d-viewer/viewer-entry.js` 的 `renderStableFrames`、`settleVisibleFrame`、`render`、`pause` 分支。
- **影响**：用户切后台再切回时，可能表现为长时间 Loading 或直到 30 秒看门狗超时才落 `failed`。
- **修复方向**：为稳定帧等待加超时/取消语义，`pause` 时显式中断等待而不是无限挂起；恢复后重新计时。

### 2.2 会导致内存暴涨或闪退

#### M1 同一张纹理在原生侧同时存在多份位图与多份文件（高）

- **现象**：纹理处理链在两个时刻同时持有大图：解码出的 `sourceImage` 与缩放后的 `outputImage` 并存（仅在两者不同时释放后者）；磁盘上是临时文件 + 会话副本两份。
- **证据**：`features/case-3d/texture-session.ts` 的 `prepareTexture` 中 `sourceImage` / `outputImage` / `result` 的生命周期。
- **影响**：三张 2048² 纹理的峰值内存远超单张理论值（单张 RGBA 2048² 约 16 MiB），是低端机 OOM 与切换卡顿的主要来源之一。
- **修复方向**：限制同时解码数量为 1 并确保解码完成即释放；优先对 `maxSidePx` 做解码时缩放（边解码边缩放）而不是先全量解码再缩放；照片类纹理改 JPEG 减小文件与解码缓冲。

#### M2 WebView 侧单张纹理在渲染进程内峰值约 4 份拷贝（高）

- **现象**：纹理路径为「读成 ArrayBuffer → 建 Blob → 生成 ObjectURL → Image 解码 → 绘入 CanvasTexture」；同一张图在渲染进程内先后出现 ArrayBuffer、Blob、解码后的 Image/位图、Canvas 位图、WebGL 纹理。
- **证据**：`assets/case-3d-viewer/viewer-entry.js` 的 `readTextureAsBlobUrl`、`loadTexture`、`createCanvasTexture`。
- **影响**：WebView 进程内存峰值被成倍放大；WebView 进程被杀即为用户可见的「闪退/白屏」。
- **修复方向**：减少中间拷贝（例如直接以纹理文件 URL 解码，仅在 iOS 必须时保留 Blob 路径）；控制 `createCanvasTexture` 的 `size` 与实际 UV 占比匹配，避免为局部 UV 生成整张 2048² 画布。

#### M3 释放路径依赖消息，dispose 可能丢失并累积 WebGL 上下文（高）

- **现象**：WebView 卸载时向 Runtime `postMessage('dispose')` 后立刻 `stopLoading()`，不等待 `case3d:disposed` 确认，也没有超时兜底。
- **证据**：`components/case-3d/case-3d-webview.tsx` 的卸载 effect 与 `shouldRunRuntime` 变化 effect；`case3d:disposed` 事件在 Host 侧无任何消费者。
- **影响**：一次 dispose 丢失就会留下一个未释放的 WebGL 上下文与 PMREM 环境贴图；在反复进入/退出预览、快速切换模型的场景下持续累积，最终表现为内存暴涨或渲染进程被杀。
- **修复方向**：dispose 增加握手与超时强制释放；按错误分类决定是否重建渲染进程；配合 M4 减少每实例的固定显存占用。

#### M4 每个 WebView 实例各自创建环境贴图（中）

- **现象**：每个 Runtime 实例独立创建 `PMREMGenerator` 与 `RoomEnvironment`，生成各自的环境贴图。
- **证据**：`assets/case-3d-viewer/viewer-entry.js` 的 `ensureEnvironmentReady`。
- **影响**：多实例场景（效果页模型池、同页多个预览）下是纯重复的显存占用。
- **修复方向**：同页多实例共享或复用环境贴图；先确认单页实例数上限再决定实现方式。

#### M5 HTML 与模型缓存同目录，存在误删与残留两个风险（中）

- **现象**：710KB 级 HTML 入口文件与所有会话目录都写在模型缓存目录内。一方面，模型缓存按 mtime 裁剪时会把 `.html` 当作可删缓存文件；另一方面，孤儿清理是「每次 JS 进程内只跑一次」的模块级 Promise，冷启动后新产生的会话目录与 HTML 在本次运行内不再回收。
- **证据**：`components/case-3d/case-3d-webview.tsx` 的 `RUNTIME_DOCUMENT_PREFIX`、`cleanupOrphanRuntimeDocuments`；`features/app-cache/model-cache.ts` 的 `trimModelCacheIfNeeded`。
- **影响**：前者可能删掉正在使用的入口导致白屏或需重试；后者在长时间使用后累积残留文件，挤占缓存配额并间接影响模型缓存的可用空间。
- **修复方向**：入口文件与模型缓存分目录存放，或让裁剪逻辑显式排除 `case3d-host-*` 与 `case-3d-*`；孤儿清理改为周期性或有界次数执行，而不是每进程一次。

#### M6 效果页模型池会为每个条目挂载 2 套预览（潜伏）

- **现象**：模型池分支会为**每个** effect item 各挂一套中心预览 + 一套侧栏预览，即 2N 套 `PhoneCaseDesignPreview`（每套一个 WebView 与一个 WebGL 上下文）。
- **证据**：`components/screens/craft/effect-media-stage.tsx` 的 `ModelPreviewPool` 及其两次 `items.map`。
- **当前状态**：**暂不可达**。两个调用方分别传了 `renderActiveOnly` 与 `preferStageViewer`，`shouldUseModelPool` 恒为 false，因此当前单页只有 1 套 Runtime。属潜伏风险，不是当前内存问题。
- **影响**：一旦有页面以默认参数接入该组件（`renderActiveOnly=false` 且 `sidePreviewMode='model'`），会瞬间挂起 2N 套 WebGL 上下文。
- **修复方向**：保留该分支但强制加上限（如最多 3 套）并在接入处加防回归断言；或在无消费方前直接删除该分支。

---

## 3. P1 — 正确性与生命周期缺陷

这些不一定直接表现为慢或崩，但会让状态与实际渲染不一致，是后续优化的前提。

| 编号 | 问题 | 证据 | 修复方向 |
| --- | --- | --- | --- |
| R1 | `allowZRotation` 是死配置：业务 Props、适配器、Runtime 配置类型都声明并传递，Runtime 从不读取，Z 轴旋转实际不可用 | `features/case-3d/types.ts`；`case-3d-model-viewer.tsx` 传入 `allowZRotation`；`viewer-entry.js` 无引用 | 二选一：Runtime 实现该行为，或从 Props 与类型中移除 |
| R2 | `usingDefaultModel` 同为死字段，Runtime 无消费者 | 同上，`viewer-entry.js` 无引用 | 若仅用于日志，改为在 Host 侧记录；否则移除 |
| R3 | `case3d:update-options` 收到新 `cameraFitScale` / `modelViewportOffsetX` 后只切背景与画质，不重新取景，画面不更新 | `viewer-entry.js` 的 `update-options` 分支 | 应用新参数后调用 `frameObject` 重新取景 |
| R4 | `update-options` 改 `renderQuality` 只改画布像素密度；原生生成本与已生成的 CanvasTexture 仍停在旧档，属「半生效」 | `viewer-entry.js` 的 `update-options`；`features/case-3d/texture-session.ts` 的原生缩放 | 明确语义：要么画质变化触发重建，要么限定为该参数不支持运行期变更 |
| R5 | `case3d:disposed` 事件 Runtime 会发出，Host 无消费者，释放没有握手也无超时兜底 | `viewer-entry.js`；Host 侧无消费代码 | 与 M3 一并实现 dispose 握手 + 超时强制释放 |
| R6 | `classifyCase3dRuntimeError` 只能区分 texture/model/webgl/timeout，无法区分弱网超时、404 与用户上传坏图 | `assets/case-3d-viewer/runtime-protocol.mjs` | 扩充错误类别（至少补 `network` 与 `asset`），支撑分型文案 |
| R7 | `withTimeoutFallback` 把超时与异常折叠成同一个 fallback，调用方拿不到原始原因 | `utils/promise-timeout.ts` | 透出原始 cause（区分 timeout / reject），供上层决定文案与重试 |
| R8 | 协议版本在 RN 侧与 shared 模块重复定义；Host 不做校验，仅 Runtime 抛错 | `features/case-3d/config.ts`；`runtime-protocol.mjs` | 单一来源 + 构建期一致性断言，Host 启动前校验 |
| R9 | 加载遮罩叠加：适配器 overlay 与 Host 内部 `ActivityIndicator` 同时存在 | `case-3d-model-viewer.tsx`；`case-3d-webview.tsx` | 只保留一层遮罩，避免双层 spinner 与重复背景 |

---

## 4. P2 — 资源与缓存

| 编号 | 问题 | 修复方向 |
| --- | --- | --- |
| C1 | `resolveCachedModelUri` 的 catch 分支与成功分支完全重复；`getCachedModelUriSnapshot`、`resolveCachedModelUriFast` 无引用者 | 合并重复分支，删除无引用导出 |
| C2 | `refreshCachedModelUri` 只删本 App 缓存文件，无法失效 okhttp 层缓存，重试可能仍拿旧模型 | 见范围外引用，不在此展开 |
| C3 | 孤儿清理是模块级一次性 Promise，冷启动后新产生的会话目录与 HTML 在本进程内不再回收 | 与 M5 一并处理 |
| C4 | 模型缓存 700MB 上限 / 560MB 裁剪目标，低端机文件缓存本身即压力来源；裁剪只在下载成功后触发 | 重新评估上限；把裁剪纳入生命周期触发点而非仅下载后 |

---

## 5. P3 — 画质与自适应

| 编号 | 问题 | 修复方向 |
| --- | --- | --- |
| Q1 | `reportQualityOnce` 的 `qualityRank` 把 `custom` 与 `high` 并列同一等级，档位比较在 `custom` 下不准确 | 修正等级映射；`custom` 需明确定义相对默认档的位置 |
| Q2 | 画质来源将增至三处（档位枚举、`INTERACTION_QUALITY_REDUCTION_ENABLED`、计划新增的自适应），优先级未定义 | 明确优先级：远端/自适应覆盖 → 页面显式档位 → 全局默认；写进 `quality-and-tuning.md` |
| Q3 | 项目无任何 feature flag / 远端配置基建，「远端开关」属新增设施而非字段命名问题 | 若确需远端开关，先立项；否则不引入 |
| Q4 | 自适应降档必须连带重建原生生成本与 WebView，否则纹理停在旧档 | 与 R4 一并设计：降档 = 重建会话，不能只改 `renderQuality` |
| Q5 | 若字面执行「删除 deviceYearClass/screenWidth/4GB 单信号降档」，会一并删掉限制并发数量的 `shouldUseConservativeModelQuality` | 分离两件事：**画质档位**不得被设备启发式覆盖（已落地）；**并发数量限制**保留 |

### 自适应画质的目标设计（P3 定稿方向）

- 默认档启动，Runtime 实测首帧耗时/帧率、`getMaxAnisotropy`、崩溃事件。
- 一次只降一档，带滞回，AsyncStorage 持久化，支持远端与手动覆盖。
- 删除以「设备年份/屏宽/4GB 单信号」直接决定**画质档位**的逻辑；`expo-device` 只做日志标签。
- 必须与 Q4 一起实现：降档需要重建原生生成本，否则只改画质字段无效。

---

## 6. 交付规范（本次新增要求）

### 6.1 打印信息标题一律中文

便于按中文关键词追溯。日志需保留可检索的 `scope` 字段（如 `case-3d`、`model-cache`）。

已符合规范：

- `[3D画质诊断]`（`components/case-3d/case-3d-webview.tsx`）

需改造的既有英文标题清单：

| 当前标题 | 位置 |
| --- | --- |
| `bundle load failed` | `case-3d-webview.tsx` |
| `runtime document write failed` | `case-3d-webview.tsx` |
| `ignored malformed runtime event` | `case-3d-webview.tsx` |
| `webview http error` | `case-3d-webview.tsx` |
| `render process gone` | `case-3d-model-viewer.tsx` |
| `resource preparation failed` | `case-3d-model-viewer.tsx` |
| `runtime error` | `case-3d-model-viewer.tsx` |
| `printable mesh contract failed` | `case-3d-model-viewer.tsx` |
| `full request watchdog expired` | `case-3d-model-viewer.tsx` / `case-3d-effect-stage-viewer.tsx` |
| `texture debug` | `case-3d-model-viewer.tsx` |
| `downloaded` / `trim failed` | `features/app-cache/model-cache.ts` |

约束：标题中文化时保持事件语义不变，不得为了中文而合并或丢失原有诊断字段。

### 6.2 重要方法与配置补齐中文注释

每条注释必须写明**用途、单位、取值范围、改动约束**（是否必须双端同步、改动后需执行哪些命令）。

| 位置 | 待补注释的项 |
| --- | --- |
| `features/app-cache/model-cache.ts` | 并发上限、缓存上限/裁剪目标、`NORMAL_MODEL_DOWNLOAD_DELAY_MS`、下载超时与取消宽限 |
| `features/case-3d/texture-session.ts` | 单次纹理操作超时、会话目录命名与清理约定 |
| `assets/case-3d-viewer/runtime-config-native.d.ts` | 声明文件的用途与与 `runtime-config.mjs` 的同步约束 |
| `assets/case-3d-viewer/runtime-config.mjs` | 档位等级映射（`qualityRank` 所在逻辑）、诊断上报字段 |
| `components/screens/craft/effect-media-stage.tsx` | `LOW_MEMORY_BYTES`、`shouldUseConservativeModelQuality`、`MODEL_STAGE_AUTO_ROTATE_DELAY_MS` |
| `components/case-3d/case-3d-webview.tsx` | 入口文件命名前缀与生命周期约定、配置哈希的用途 |

---

## 7. 对早期草稿的修正

早期草稿（本文件历史版本）存在以下问题，重写后按如下方式处理：

**已完成项，从「待优化」移出（列入「明确不做」）**

- 设备画质诊断「每次 App 运行只打印一次」——已实现。
- `hasLoadedCase3dPreview` 预热状态判断——已在使用。
- `DEFAULT_RENDER_QUALITY` 作为 RN Host 与 Runtime 的单一默认档——已落地。

**表述纠正**

- `normal` 的 2.5 秒延迟只作用于**首个** `normal` 任务的启动，不是每项排队延迟。
- `viewer:test` 中「纹理档位一致性断言」**已存在**，应写为扩展新断言，而非新增能力。
- 效果页模型池当前不可达（见 M6），早期草稿将其描述为现存内存问题不准确，已改为潜伏风险并加防回归断言。

**Files 段补齐**

早期草稿缺少：`features/case-3d/types.ts`（`update-options` 载荷扩展必须改类型）、`utils/promise-timeout.ts`。

**P0 打点具体字段**

早期草稿只写「先加分段打点」，未给字段。现明确为：`bundleRead`、`modelResolve`、`textureSession`、`runtimeInit`、`firstFrame`、`modelLoaded`，各段独立计时，随 `case3d:quality-profile` 一次性上报。

---

## 8. Files（实施涉及文件）

| 文件 | 涉及内容 | 优先级 |
| --- | --- | --- |
| `features/app-cache/model-cache.ts` | 并发与优先级（S1）、缓存上限与裁剪（C4）、重复分支与死代码（C1）、中文注释 | P0 / P2 |
| `features/case-3d/texture-session.ts` | 纹理管线：并发、拷贝、格式、尺寸（S3 / M1）、中文注释 | P0 |
| `components/case-3d/case-3d-webview.tsx` | 文档复用、增量更新、dispose 握手（S2 / M3 / M5）、日志标题、注释 | P0 |
| `components/case-3d/case-3d-model-viewer.tsx` | 资源会话生命周期、看门狗、遮罩（R5 / R9）、日志标题 | P0 / P1 |
| `features/case-3d/config.ts` | Host 超时/重试策略、协议版本单一来源（R8） | P1 |
| `features/case-3d/types.ts` | `update-options` 载荷扩展、死字段清理（R1 / R2） | P1 |
| `assets/case-3d-viewer/viewer-entry.js` | 首帧、`update-options` 行为、Loader 裁剪（S4 / S5 / R3 / R4） | P0 / P1 |
| `assets/case-3d-viewer/runtime-protocol.mjs` | 错误分型扩展（R6）、中文注释 | P1 |
| `utils/promise-timeout.ts` | 透出原始 cause（R7） | P1 |
| `components/case-3d/case-3d-effect-stage-viewer.tsx` | 邻近预取与恢复策略、日志标题 | P1 |
| `components/screens/craft/effect-media-stage.tsx` | 并发上限与设备启发式边界（M6 / Q5）、中文注释 | P1 |
| `assets/case-3d-viewer/runtime-config.mjs` | 档位等级映射（Q1）、注释 | P3 |

---

## 9. Test Plan

### 9.1 自动检查

```bash
npm run viewer:test
npm run viewer:build      # 连续执行两次，产物必须一致
npm run lint
npx tsc --noEmit
node --check assets/case-3d-viewer/viewer-entry.js
```

Viewer 源码改动必须重新构建并同步提交 bundle；`viewer:test` 需扩展覆盖 P0/P1 各条新增断言（并发上限、`update-options` 重取景、dispose 握手、协议版本一致性）。

### 9.2 量化验收门槛

| 指标 | 门槛 |
| --- | --- |
| 冷启 TTI（进入预览 → `case3d:model-loaded`，`high`，4G） | ≤ 6000ms |
| 热启 TTI（同设计二次进入） | ≤ 2000ms |
| bundle 读取 | ≤ 800ms 冷 / ≤ 300ms 热 |
| 纹理会话准备 | ≤ 1500ms |
| 首帧渲染 | ≤ 800ms |
| 手势期间帧耗 P90 | ≤ 33ms，jank ≤ 5% |
| 空闲态 rAF | 空闲帧数为 0（按需渲染，不常驻 60FPS） |
| 内存 | 第 3 次退出为基线，第 20 次退出增幅 ≤ 20%，且不得持续单调增长 |
| 同时活跃 WebView | 单模型/效果页 ≤ 1；模型池若启用 ≤ 3 |
| 自适应滞回 | 连续 3 个会话首帧 > 4000ms 降一档；连续 5 个会话 ≤ 3000ms 回升一档；单次异常不触发 |

**校准规则（写死，不得放宽）**：Phase 0 基线 P50 采集完成后，绝对门槛仅允许按 `min(基线 P50 × 0.7, 本文数值)` 的方向收紧；任何放宽必须回到本文档评审并更新本表。

### 9.3 功能矩阵

沿用 `docs/3d-rebuild/verification.md`（单模型/舞台/画质/Android 启动/异常/生命周期/默认模型），并为 P0、P1 每条补一条回归用例：

- 单层、双层、仅背景双层、磁环四种贴图组合。
- 舞台快速切换、非零索引进入与返回、邻近预加载、单项失败重试。
- 弱网、404、损坏 GLB、损坏纹理、缺少可打印 Mesh、WebView 进程终止。
- 加载中/加载后前后台切换、路由返回、组件卸载、重试。
- 效果页与设计预览页单页 Runtime 数量断言。

### 9.4 前置条件（当前全部阻塞）

`docs/3d-rebuild/verification.md` 已记录，以下条件在本次计划编写时**均不满足**，所有 UI/真机验收项目前不可执行：

- iOS Simulator 插件缺失（`IOS_SIMULATOR_PLUGIN_REQUIRED`）。
- Android 缺少约定的 `codex_api34_arm` AVD（仅有 `Coffee-Device`、`Medium_Phone`）。
- Maestro 未安装。
- iOS 真机与 Android 压力矩阵（连续进出 20 次、舞台切换 50 次、前后台 10 次）未执行。

在这些条件补齐前，只能完成自动检查与静态验证；任何「已通过」的结论必须注明设备、系统、构建类型与通过/失败/阻塞状态。

---

## 10. Assumptions

- 本文档是 3D 预览优化问题的唯一真相源；早期草稿的结论以第 7 节「对早期草稿的修正」留痕，不另建文件。
- 范围外问题只引用路径，不复述内容，实施时以原文为准。
- 量化门槛为定稿数值，评审阶段可调整；Phase 0 之后只能按第 9.2 节写死的校准规则收紧。
- 日志标题中文化、重要方法与配置中文注释为本次新增交付规范，需在实施任何一项修复时同步完成，不作为独立后续任务。
- 不改动 `docs/3d-rebuild/` 下现有文档。已核对 `interfaces.md`、`architecture.md`、`quality-and-tuning.md`、`known-issues.md` 均未声明或引用 `allowZRotation`，因此 R1 的修正只需处理代码侧（Props 与类型），不会与现有文档冲突。
