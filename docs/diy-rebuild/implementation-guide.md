# DIY 模块重构实施指南（开发文档）

> 状态：2026-10-10 已迁移入口、预览与工作区基础 UI；workspace 已分离视图/逻辑并抽出总览、顶部栏、可视区与局部弹层，领域、画布及未迁移操作组件仍复用旧代码。当前执行顺序与逐步回退以 [ui-operation-steps.md](./ui-operation-steps.md) 为准。
> 分支：`diy_rebuild`。事实以代码为准，本文件与代码冲突时以代码为准并回填本文件。
> 前置阅读：`current-state.md`（现状与死代码）、`target-architecture.md`（目标分层）、`interfaces.md`（契约）、`preview-latency.md`（预览链路）、`verification.md`（验收）。

## 1. 目标与边界

**目标**：在原地完全重构 DIY 模块的目录、页面编排、逻辑、接口、状态、持久化和画布实现。旧版 UI 与操作行为是不可变验收基线，本次不做视觉重设计；iOS/Android 可以统一底层实现，但页面布局、样式、弹层、操作顺序、手势反馈和输出结果必须与旧版一致。只有完整人工验收及消费者迁移完成后，才删除旧实现。

**必须遵守的边界**：

- 只改 DIY 模块：路由 `/diy-editor`、`/diy-image-crop`、`/design-preview`，以及 DIY 的画布、面板、草稿仓储、导出、预览组装。
- 页面模块按 `index.tsx`、`index.logic.ts`、`index.api.ts`、`index.type.ts` 与 `components/` 拆分；`index.api.ts` 只处理接口调用与 DTO 映射，`index.logic.ts` 只处理页面/业务逻辑。
- 上述五项是每个 DIY 页面目录的强制模板；页面暂时没有远端接口时仍保留 `index.api.ts` 作为窄接口边界，不得用它制造无意义请求或承载 UI 状态。该模板不套用于按领域职责拆分的 `features/diy/`。
- 新功能代码不得继续写入旧 `components/diy-editor/`、`features/diy-editor/` 或旧 workspace；这些目录仅用于重构期对照、回退和未迁移消费者。
- **不改**：`features/case-3d`、`assets/case-3d-viewer`（3D Runtime）、`modules/keaiji-factory-tiff`、`features/factory-composite`、`features/order`、下单与支付流程。
- 对外函数名与签名保持不变；P7 前将上述当前消费者的 import 迁移到 `features/diy`，仅改引用路径，不改变业务逻辑。

## 2. 最终目录结构

```text
app/
  diy-editor.tsx              薄路由（不改）
  diy-image-crop.tsx          薄路由（不改）
  design-preview.tsx          薄路由（不改）

components/screens/craft/diy/                ← 页面编排层（新）
  index.tsx                                  DIY 路由页组合
  index.logic.ts                             页面状态与业务编排
  index.api.ts                               接口调用与 DTO 映射
  index.type.ts                              页面类型契约
  components/                               当前页面局部组件
  workspace/                                总览与精调工作区
    index.tsx                                UI 组合，复用旧版布局与样式
    index.logic.ts                           手势、选中、图层与保存编排
    index.api.ts                             工作区接口边界
    index.type.ts                            工作区类型契约
    export/use-diy-export.ts                 离屏截图队列与生命周期（S6-A 已归档）
    components/                              工具栏、弹层、画布局部组件
  image-crop/                               显式裁剪/处理流程
    index.tsx index.logic.ts index.api.ts index.type.ts components/
  design-preview/                           360° 草稿预览页
    index.tsx index.logic.ts index.api.ts index.type.ts components/
  canvas/                                    跨页面画布接线组件
    diy-canvas-hit-area.tsx                  统一命中实现

features/diy/                                ← 领域层（新）
  index.ts                                  对外统一导出（同名同签名）
  document/                                 唯一可编辑事实
    types.ts commands.ts queries.ts validate.ts constants.ts
  editor/                                   唯一编辑状态、手势事务与自动保存
  font/                                     字体仓储与字重处理
  draft/                                    持久化
    index.ts storage.ts assets.ts
  export/                                   导出
    snapshot.ts plan.ts run.ts
  preview/                                  360° 预览
    session.ts                              内存会话（由现 preview-session.ts 迁入）
    use-diy-preview-entry.ts                DIY 草稿入口组件/hook（editor / craft 参数区分）
    textures.ts                             纹理分辨率与层选择
  image/                                    图片处理工具
    crop-utils.ts image-format.ts flipped-image-cache.ts
    line-art-inner-clip.ts line-art-inner-clip-detection.ts
    png-alpha-decoder.ts cutout-outline.ts
    字体仓储与字重工具归 font/

hooks/                                        跨页面行为（沿用）
```

**依赖方向**：`app → components/screens/craft/diy → features/diy → api/utils/constants`。
`features/diy/document` 不得 import React、页面或路由。

页面目录职责固定如下：

- `index.tsx`：只组合旧版 UI、绑定状态和事件，不直接访问远端接口或写持久化规则。
- `index.logic.ts`：承载页面状态、业务编排、手势提交、导航时序和领域命令调用。
- `index.api.ts`：承载本页需要的接口调用与 DTO 映射，不放 UI 状态或手势逻辑。
- `index.type.ts`：声明页面参数、视图模型和事件契约。
- `components/`：只放当前页面局部 UI，视觉样式以旧版页面为基线。

## 3. 并行策略与切换点

2026-10-10 用户确认调整：UI 迁移阶段允许临时依赖旧领域、画布和工作区；已迁移页面直接切正式导出，并保留旧页面供切回。下表 P0–P7 是最终架构替换的门禁，不再限制保行为的页面拆分与逐页接入。完整切换、旧依赖移除与删除仍需人工验收。

重构期间**旧代码保留**，便于新旧功能对比；新代码全部落在上述新目录。

| 阶段 | 旧代码状态 | 路由指向 |
| --- | --- | --- |
| P0–P5 | 保留，仍可运行 | UI/操作层可逐页接正式路由；新 v3 领域必须隔离数据后再验收 |
| P6 切换 | 保留但不再被正式路由引用 | 完成新旧对照后一次性切换三个正式路由 |
| P7 清理 | 删除 | 新实现 |

当前接入方式：三个薄路由不改；`components/screens/craft/index.ts` 已将 DIY 入口与预览页切到新 `diy/`，裁剪页仍使用旧页面。新入口接新 workspace，继续复用旧领域与画布；新预览页接旧内存会话。

**切换前必须**：P0 在旧实现冻结 JSON、素材、导出图和录像；新旧实现在独立工作树、构建或受控测试入口中分别导入这批固定样本，完成导出与预览对照。不得依赖 切换 v3 后不可见的本机旧草稿。结果记入 `verification.md`。

**删除清单（P7 执行，独立提交）**：`components/diy-editor/`、`features/diy-editor/`、`components/screens/craft/diy-editor-workspace.tsx`、`components/screens/craft/diy-editor-workspace/`、`diy-editor-screen.tsx`、`single/dual-layer-diy-editor-screen.tsx`、`diy-image-crop-screen.tsx`；以及死代码 `sticker-repository.ts`、`diy-editor-toolbar/header/footer/selection-actions/preview-modal/submit-confirm-modal`、`diy-editor-panels.tsx` 中的 `DiyTextPanel`/`DiyStickerPanel`/`DiyCutoutGuideSheet`、贴纸类型与 `createStickerElement`/`addStickerElement`。P7 前必须完成 `features/order`、`features/factory-composite`、`features/device`、`features/app-cache`、选机/效果/材质和首页草稿预览的 import 迁移；不保留旧路径转发层。

## 4. 分阶段实施

### P0 基线与回归冻结（0.5–1 人周）

- 固定 4 个样本草稿，覆盖工艺与规格的完整组合：无磁环单层、带磁环单层、无磁环双层、带磁环双层。
- 四个样本优先使用同一款同时具备 `modelRingImg`、`modelCutterImg`、`modelCutterRingImg` 且目录提供单双层效果与裸壳/磁环规格的机型，避免机型差异干扰对照。
- 每个样本在 iOS/Android 各导出 `composite` / `printImg1` / `printImg2`，记录像素尺寸与关键区域截图。
- 导出对应草稿 JSON 作为结构参照；录制编辑主链路视频。
- 产出：`verification.md` 第 1 节的证据归档。
- Android 冷启动专项：进入带默认选中图层的编辑器后立即拖动，记录手势开始、首帧视觉更新和手势结束时间；同步记录线稿下载/读取、PNG 解压、Alpha 解码、内侧几何扫描和字体恢复耗时。当前“拖动数秒不动、随后跳到终点”列为 P0 阻断项。
- 诊断结论必须定位到首个阻塞边界。优先验证 `resolveDiyLineArtInnerClip` 的纯 JS 解压和逐像素扫描，但不得在无数据时把它直接写成唯一根因。

### P1 领域核心 `features/diy/document`（1.5–2 人周）

- `types.ts`：`DiyDocument` / 元素 / 场景（见 `interfaces.md` 第 1 节）；对外保留 `DiyDraft` 类型别名。
- `commands.ts`：`(doc, payload) => DiyDocument | null` 纯函数命令集（见 `interfaces.md` 第 2 节）。
- queries 管理排序、命中几何、计数与摘要；新领域不实现撤销历史，editor/ 保留手势事务快照。
- `constants.ts`：`DIY_MAX_TOTAL_ELEMENTS = 20`（当前旧版为 24，本次按已确认产品规则调整）、画布尺寸、描边/字号档位、`DIY_EXPORT_MAX_ATTEMPTS`。
- 单测：`commands.test.mjs`、`queries.test.mjs`（含 `hitTestElement`），并在本阶段新增 `npm run diy:test` 统一执行这些测试。
- 验收：命令层可脱离 UI 单测通过；第 20 个元素可加，第 21 个新增、复制或裁剪回写均被拒绝并显示统一提示。

### P2 持久化 `features/diy/draft`（1–1.5 人周）

- 旧仓储拆为 draft/storage、draft/assets 及 image/ 当前图片抠图服务；不迁移独立图库同步。
- `index.ts` 保持全部对外函数同名同签名（清单见 `interfaces.md` 第 4 节）。
- v3 使用 interfaces.md 定义的独立 keys 与目录，旧 v2 不读取、不迁移、不清空；账号、订单和公共缓存不受影响。
- 验收：`features/order`、`features/factory-composite`、`features/device`、`features/app-cache` 等消费者仅完成 import 迁移即可编译通过，业务行为与 P0 基线一致。

### P3 统一渲染器与命中组件（2–3 人周，关键路径）

- `diy-canvas-renderer.tsx`：目标使用一份 `react-native-svg` 绘制，承载图层、机型蒙版、线稿内侧裁切、越界预览、翻转渲染、抠图轮廓；只有统一实现通过双端人工对照后，才删除 iOS 的 `MaskedView` 分支。
- `diy-canvas-hit-area.tsx`：**唯一命中实现**，详见第 5.1 节。
- Android 每元素常驻 `Pressable` 命中层仅在新命中方案达到旧版选择、手势和可访问行为后删除；元素级 `Pressable` 不再承担选择职责。
- 平台差异只保留两处：翻转变体缓存是否必需（保留 `flipped-image-cache`）、导出重试次数（配置化）。
- 验收：冷启动首次点选、失焦后点回、新上传图片立即点选、点空白取消选中、越界元素可选中，双端结果与旧版一致。统一技术实现不是牺牲 UI、手势或稳定性的理由。

### P4 导出与预览 `features/diy/export` + `features/diy/preview`（1.5–2 人周）

- `export/`：`snapshot.ts`（`DiyDocument` → 不可变快照）、`plan.ts`（`'preview' | 'print'` 两类计划）、`run.ts`（等待就绪、截图、重试与释放）。
- `preview/session.ts`：由现 `preview-session.ts` 迁入，`buildDiyPreviewTextures` 增加 `activeScene` 与 `renderQuality`。
- `preview/use-diy-preview-entry.ts`：**统一 360° 预览入口**，详见第 5.2 节。
- 验收：单层必出 `printImg1`；双层必出 `printImg1` + `printImg2`；预览按 `activeScene` 取层；提交 ≠ 下单。

### P5 页面编排拆分（1–1.5 人周）

- 把 `diy-editor-workspace.tsx`（3315 行）拆为 `workspace/index.tsx`、`index.logic.ts`、`index.api.ts`、`index.type.ts`、`use-diy-export.ts` 与 `components/`。
- 旧版 UI 样式可直接迁入新 `components/`，但旧文件不得成为新目录的运行时依赖。
- 验收信号：页面组合、逻辑、接口和类型职责清晰；页面层不再出现 `Platform.OS` 决定草稿结构或导出规则的判断；视觉和操作逐项对照旧版无回归。

### P6 切换与对照验证（0.5 人周）

- 改 `components/screens/craft/index.ts` 的导出来源，路由指向新实现；旧实现保留不再被引用。
- 新旧对照：同一草稿分别走旧/新链路，比对导出图像素尺寸、结构 JSON、预览耗时。

### P7 删除与文档收口（0.5 人周）

- 执行第 3 节的删除清单（独立提交，便于回滚）。
- 执行 `verification.md` 的“旧代码删除前置验证清单”；未全部通过不得删除。
- 同步更新 `docs/项目架构与维护指南.md`、`docs/页面与组件分层说明.md`、`docs/项目文件职责索引.md`、`docs/项目说明文档.md` 的 DIY 段落。

## 5. 关键实现细节

### 5.1 命中组件（`diy-canvas-hit-area.tsx`）

- 单一 RNGH `Gesture.Tap().runOnJS(true)`，按下时按图层数组**自顶向底**做逆变换矩形命中，命中即 `onHitElement(id)`，未命中 `onPressEmpty()`。
- 命中数学抽成纯函数 `hitTestElement(doc, sceneKey, point)` 放在 `features/diy/document/queries.ts`，可单测、两 variant 共用。
- **降级契约**：组件暴露 `variant: 'gesture' | 'fallback'`。
  - `gesture`（默认）：RNGH 手势承载命中。
  - `fallback`：单一全画布 `Pressable` 覆盖层承载同一套 `hitTestElement` 数学命中（仍不使用每元素常驻层）。
- 命中手势用 `useMemo` 稳定引用，内部通过 ref 读取最新草稿，避免 Fast Refresh 后 handler 失效。
- **必须验证的历史坑**（来源：提交 `cbc74e4b8`）：
  1. 冷启动首次点选（当时 RNGH 首击需多点/延迟）；
  2. Fabric 首次提交未落定时，新上传图片的命中（当年正是它为常驻层的原因）。
  任一项不通过即切 `fallback`，并在文档记录原因。
- 无障碍不做。

### 5.2 360° 预览统一入口（`use-diy-preview-entry.ts`）

统一两个 DIY 草稿入口，参数区分行为：

| 入口 | 触发方 | 行为 |
| --- | --- | --- |
| `editor` | `/diy-editor` | 现场按**画质上限**生成预览纹理，只生成当前 `activeScene` 所需层，写入内存 Preview Session |
| `craft` | `select-craft-screen.tsx` | 不现场截图；复用草稿已保存的高清 `printImg1/printImg2`，由纹理会话按画质上限准备纹理 |

- 参数：`{ source, draft, activeScene, renderQuality }`，返回 `{ sessionId, isLoading, error }`。
- 我的设计和热门作品保持既有 `PhoneCaseDesignPreview` 路径，仅做无回归观察；它们不使用该 hook，也不进入本期 DIY 入口统一范围。
- **纹理与印刷解耦**：编辑页预览纹理按 `CASE_3D_TEXTURE_MAX_SIDE_BY_QUALITY`（`high`=1536 / `low`=1024）从最新快照生成，只存于 Preview Session；不再先按线稿像素（约 1886×3902）截图后再被 `texture-session` 降采样。列表入口没有现场截图，但会从已保存的高清印刷图读取并限尺寸。
- **两段 loading**：编辑器内为「正在生成预览图」的明确加载态（期间冻结会改变设计状态的入口，含请求 token 使旧任务失效）；跳转后为 3D 页模型加载态。两段都不显示旧纹理。
- 印刷图维持现状：保存/提交/下单时按线稿像素导出，继续使用既有 `printImg1Uri` / `printImg2Uri`；不新增低清纹理的草稿、订单或工厂图字段。
- **不采用 `toDataURL`**：`react-native-svg@15.12.1` 的实现于 Android 在 UI 线程同步分配整张 ARGB_8888 位图并输出 base64（1886×3902 约 29 MB），比 `view-shot` 更差。

### 5.3 大图资产：预览变体 + 原图

- 资产入草稿时生成两份：
  - **原图**：`uri`，供导出与工厂链路读取（对外语义不变）。
  - **预览变体**：`previewUri`，最大边约 1280，供编辑器渲染与命中。
- 生成用解码期降采样（`expo-image` 的 `Image.loadAsync(uri, { maxWidth })`）避免先解全图；落盘到草稿目录；失败可重试且不阻塞导入。
- 编辑器画布读 `previewAssetUriMap`，导出读 `assetUriMap`；两者宽高比一致，`transform` 与 `contentMode` 几何不变。
- Android 翻转变体（`flipped-image-cache`）基于预览变体生成，降低旋转翻转时的内存与掉帧。
- 草稿 schema 新增 `assets[].previewUri`；旧草稿不迁移（v3 独立存储）。

### 5.4 导出计划

| 计划 | 尺寸口径 | 层 | 用途 |
| --- | --- | --- | --- |
| `preview` | 画质上限（1536 / 1024） | 仅当前 `activeScene` 所需层 | 360° 预览纹理 |
| `print` | 线稿实际像素 | 单层 1 张、双层 2 张 | 保存/提交/下单/工厂合成 |

`runExport` 必须先 await 快照所需的全部翻转变体就绪再截图；失败必须释放提交态并抛出可重试错误，不得回退旧导出结果。

## 6. 测试与验收

- 自动化仅作辅助：`npm run lint`、`npx tsc --noEmit` 必过；最小单测守护命令、手势事务、`hitTestElement`、导出计划、图层上限和预览会话。人工验收稳定后，可精简重复且维护成本高的测试文件，但不能提前移除关键领域不变量保护。
- 人工验收是最终标准：在 iOS/Android 上逐项对照旧版页面布局、工具栏、弹层、按钮状态、手势反馈、选中态、图层顺序、保存/返回/重开和导出结果。自动测试或静态检查通过不能替代该结论。
- 画布命中专项：冷启动首次点选、失焦点回、新上传图片立即点选、点空白取消、越界元素可选中；`gesture` 与 `fallback` 两 variant 均需通过。
- 预览专项：`editor` 与 `craft` 分别测「点击 → 图片 loading 完成 → 跳转 → 模型显示」分段耗时，单/双层各 3 次取中位数；确认无旧纹理、预览期无法改设计。我的设计和热门作品只做既有路径无回归检查。
- 大图专项：导入 >10 MB 图片，观察缩放旋转帧率、导出清晰度、翻转无残影。
- 不变量：单层必有 `printImg1`，双层必有 `printImg1`+`printImg2`；提交 ≠ 下单；`features/order` 与 `features/factory-composite` 不受影响。
- 完整矩阵见 `verification.md`。

## 7. 风险与对策

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| 统一 svg 后 Fabric 首次命中失败 | 编辑器点不中 | P3 首日做命中 POC，两 variant 齐备，任一历史坑复现即切 `fallback` |
| 图片解码完成前导出 | 导出图缺图 | 导出前 await 资产与反转变体就绪，用 P0 分段日志对照 |
| 导出裁剪尺寸漂移 | 印刷图错位 | 以 P0 基线像素尺寸为断言逐层比对 |
| 大图预览变体与导出图不一致 | 用户所见与成品不符 | 两图同源、宽高比一致；导出只读原图；对照验证 |
| 切换后旧实现仍在仓库 | 误引用、混淆 | P6 后即改 index 导出，P7 独立提交删除 |
| 完全重写漏功能 | 用户能力缺失 | 以 `current-state.md` 能力清单与 `verification.md` 矩阵为准入 |
