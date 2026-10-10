# DIY 模块重构实施指南（开发文档）

> 状态：实施中。新领域核心与可独立测试的导出/预览基础已落地，生产入口尚未切换。
> 分支：`diy_rebuild`。事实以代码为准，本文件与代码冲突时以代码为准并回填本文件。
> 前置阅读：`current-state.md`（现状与死代码）、`target-architecture.md`（目标分层）、`interfaces.md`（契约）、`preview-latency.md`（预览链路）、`verification.md`（验收）。

## 1. 目标与边界

**目标**：在原地完全重构 DIY 模块，删除并行死代码，统一双端画布实现，修复已确认缺陷，改善 iOS/Android 体验；功能等价，不新增用户可见入口。

**必须遵守的边界**：

- 只改 DIY 模块：路由 `/diy-editor`、`/diy-image-crop`、`/design-preview`，以及 DIY 的画布、面板、草稿仓储、导出、预览组装。
- **不改**：`features/case-3d`、`assets/case-3d-viewer`（3D Runtime）、`modules/keaiji-factory-tiff`、`features/factory-composite`、`features/order`、下单与支付流程。
- 对外函数名与签名保持不变；P7 前将上述当前消费者的 import 迁移到 `features/diy`，仅改引用路径，不改变业务逻辑。

## 2. 最终目录结构

```text
app/
  diy-editor.tsx              薄路由（不改）
  diy-image-crop.tsx          薄路由（不改）
  design-preview.tsx          薄路由（不改）

components/screens/craft/diy/                ← 页面编排层（新）
  diy-editor-screen.tsx                      解析路由参数、挂载工作区
  diy-image-crop-screen.tsx                  裁剪页（由现 craft/diy-image-crop-screen.tsx 迁入）
  use-diy-workspace.ts                       总览/精调态切换、离开保护、保存编排
  use-diy-export.ts                          导出/提交编排 + 页面级交互锁 + 请求 token
  views/
    diy-overview-view.tsx                    总览态视图
    diy-fine-editor-view.tsx                 精调态视图
    fine-editor-toolbar.tsx                  精修工具条（缩放/旋转/抠图/描边/文字）
  sheets/
    diy-image-panel.tsx
    diy-layers-panel.tsx
    diy-cutout-panel.tsx                     抠图（对选中图片）
    diy-cutout-result-sheet.tsx
    text-keyboard-input.tsx
    text-font-editor-sheet.tsx
    text-color-editor-sheet.tsx
    image-outline-editor-sheet.tsx
    diy-leave-confirm-sheet.tsx
  dialogs/
    diy-selected-image-cutout-dialog.tsx
    diy-missing-foreground-dialog.tsx
  canvas/                                    ← 画布组件（新）
    diy-canvas.tsx                           可见画布薄壳：布局 + 事件接线
    diy-canvas-renderer.tsx                  唯一绘制实现（react-native-svg）
    diy-canvas-hit-area.tsx                  唯一命中实现（RNGH 手势，可降级）
    diy-canvas-selection-overlay.tsx         选中框/手柄（迁入）
    diy-canvas-element.tsx                   图片/文字/抠图渲染件
    diy-canvas-svg-layers.tsx                SVG 图层绘制（合并进 renderer）
    diy-cutout-outline.tsx
    diy-editor-ruler.tsx
    diy-editor-opacity-slider.tsx

features/diy/                                ← 领域层（新）
  index.ts                                  对外统一导出（同名同签名）
  document/                                 唯一可编辑事实
    types.ts commands.ts history.ts queries.ts validate.ts constants.ts
  draft/                                    持久化
    index.ts storage.ts assets.ts cutout-library.ts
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
    font-repository.ts font-variation.ts

hooks/                                        跨页面行为（沿用）
```

**依赖方向**：`app → components/screens/craft/diy → features/diy → api/utils/constants`。
`features/diy/document` 不得 import React、页面或路由。

## 3. 并行策略与切换点

重构期间**旧代码保留**，便于新旧功能对比；新代码全部落在上述新目录。

| 阶段 | 旧代码状态 | 路由指向 |
| --- | --- | --- |
| P0–P5 | 保留，仍可运行 | 旧实现 |
| P6 切换 | 保留但不再被引用 | 新实现（改 `components/screens/craft/index.ts` 的导出来源） |
| P7 清理 | 删除 | 新实现 |

切换方式：`components/screens/craft/index.ts` 中 `DiyEditorScreen` / `DiyImageCropScreen` / `DesignPreviewScreen` 改从新目录导出；三个薄路由文件与 `app/_layout.tsx` 的路由声明均不需要改。

**切换前必须**：P0 在旧实现冻结 JSON、素材、导出图和录像；新旧实现在独立工作树、构建或受控测试入口中分别导入这批固定样本，完成导出与预览对照。不得依赖 schema v3 清空后的本机旧草稿。结果记入 `verification.md`。

**删除清单（P7 执行，独立提交）**：`components/diy-editor/`、`features/diy-editor/`、`components/screens/craft/diy-editor-workspace.tsx`、`components/screens/craft/diy-editor-workspace/`、`diy-editor-screen.tsx`、`single/dual-layer-diy-editor-screen.tsx`、`diy-image-crop-screen.tsx`；以及死代码 `sticker-repository.ts`、`diy-editor-toolbar/header/footer/selection-actions/preview-modal/submit-confirm-modal`、`diy-editor-panels.tsx` 中的 `DiyTextPanel`/`DiyStickerPanel`/`DiyCutoutGuideSheet`、贴纸类型与 `createStickerElement`/`addStickerElement`。P7 前必须完成 `features/order`、`features/factory-composite`、`features/device`、`features/app-cache`、选机/效果/材质和首页草稿预览的 import 迁移；不保留旧路径转发层。

## 4. 分阶段实施

### P0 基线与回归冻结（0.5–1 人周）

- 固定 4 个样本草稿，覆盖工艺与规格的完整组合：无磁环单层、带磁环单层、无磁环双层、带磁环双层。
- 四个样本优先使用同一款同时具备 `modelRingImg`、`modelCutterImg`、`modelCutterRingImg` 且目录提供单双层效果与裸壳/磁环规格的机型，避免机型差异干扰对照。
- 每个样本在 iOS/Android 各导出 `composite` / `printImg1` / `printImg2`，记录像素尺寸与关键区域截图。
- 导出对应草稿 JSON 作为结构参照；录制编辑主链路视频。
- 产出：`verification.md` 第 1 节的证据归档。

### P1 领域核心 `features/diy/document`（1.5–2 人周）

- `types.ts`：`DiyDocument` / 元素 / 场景（见 `interfaces.md` 第 1 节）；对外保留 `DiyDraft` 类型别名。
- `commands.ts`：`(doc, payload) => DiyDocument | null` 纯函数命令集（见 `interfaces.md` 第 2 节）。
- `history.ts`：快照式 undo/redo。`queries.ts`：排序、命中几何、计数、摘要。
- `constants.ts`：`DIY_MAX_TOTAL_ELEMENTS = 20`（由 24 收紧）、画布尺寸、描边/字号档位、`DIY_EXPORT_MAX_ATTEMPTS`。
- 单测：`commands.test.mjs`、`history.test.mjs`、`queries.test.mjs`（含 `hitTestElement`），并在本阶段新增 `npm run diy:test` 统一执行这些测试。
- 验收：命令层可脱离 UI 单测通过；第 20 个元素可加、第 21 个被拒。

### P2 持久化 `features/diy/draft`（1–1.5 人周）

- 由现 `features/diy-editor/repository.ts` 拆为 `storage`（索引与文件）、`assets`（素材复制/写盘/派生图）、`cutout-library`（远端同步）。
- `index.ts` 保持全部对外函数同名同签名（清单见 `interfaces.md` 第 4 节）。
- schema 升到 v3：沿用「版本变化即清空旧草稿」策略，账号/订单/模型缓存不受影响。
- 验收：`features/order`、`features/factory-composite`、`features/device`、`features/app-cache` 等消费者仅完成 import 迁移即可编译通过，业务行为与 P0 基线一致。

### P3 统一渲染器与命中组件（2–3 人周，关键路径）

- `diy-canvas-renderer.tsx`：一份 `react-native-svg` 绘制，承载图层、机型蒙版、线稿内侧裁切、越界预览、翻转渲染、抠图轮廓；删除 iOS 的 `MaskedView` 分支。
- `diy-canvas-hit-area.tsx`：**唯一命中实现**，详见第 5.1 节。
- 删除 Android 每元素常驻 `Pressable` 命中层及其 `accessibilityLabel` 分支；元素级 `Pressable` 不再承担选择职责。
- 平台差异只保留两处：翻转变体缓存是否必需（保留 `flipped-image-cache`）、导出重试次数（配置化）。
- 验收：冷启动首次点选、失焦后点回、新上传图片立即点选、点空白取消选中、越界元素可选中，双端一致。

### P4 导出与预览 `features/diy/export` + `features/diy/preview`（1.5–2 人周）

- `export/`：`snapshot.ts`（`DiyDocument` → 不可变快照）、`plan.ts`（`'preview' | 'print'` 两类计划）、`run.ts`（等待就绪、截图、重试与释放）。
- `preview/session.ts`：由现 `preview-session.ts` 迁入，`buildDiyPreviewTextures` 增加 `activeScene` 与 `renderQuality`。
- `preview/use-diy-preview-entry.ts`：**统一 360° 预览入口**，详见第 5.2 节。
- 验收：单层必出 `printImg1`；双层必出 `printImg1` + `printImg2`；预览按 `activeScene` 取层；提交 ≠ 下单。

### P5 页面编排拆分（1–1.5 人周）

- 把 `diy-editor-workspace.tsx`（3315 行）拆为 `use-diy-workspace` + `use-diy-export` + `views/` + `sheets/` + `dialogs/`。
- 验收信号：单文件 ≤ 400 行；编排 hook 不直接包含 JSX；页面层不再出现 `Platform.OS` 决定草稿结构或导出规则的判断。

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
- 草稿 schema 新增 `assets[].previewUri`；旧草稿不迁移（v3 清空）。

### 5.4 导出计划

| 计划 | 尺寸口径 | 层 | 用途 |
| --- | --- | --- | --- |
| `preview` | 画质上限（1536 / 1024） | 仅当前 `activeScene` 所需层 | 360° 预览纹理 |
| `print` | 线稿实际像素 | 单层 1 张、双层 2 张 | 保存/提交/下单/工厂合成 |

`runExport` 必须先 await 快照所需的全部翻转变体就绪再截图；失败必须释放提交态并抛出可重试错误，不得回退旧导出结果。

## 6. 测试与验收

- 自动化：`npm run lint`、`npx tsc --noEmit` 必过；单测覆盖命令、history、`hitTestElement`、导出计划、图层上限、预览变体尺寸。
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
