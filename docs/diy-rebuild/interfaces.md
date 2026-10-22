# DIY 公共接口与数据契约

> 本文件定义重构后的边界契约。实现方按此编码，评审方按此验收。
> 命名以 TypeScript 为准；已有外部消费方依赖的名字保持不变。

## 1. 领域数据（`features/diy/document/types.ts`）

```ts
/** 结构版本；v3 使用独立存储空间，不读取旧 v2 草稿。 */
export const DIY_DOCUMENT_SCHEMA_VERSION = 3;

export type DiySceneKey = 'background' | 'foreground';
export type DiyCraftMode = 'single' | 'dual';

/** 元素类型：贴纸已删除。 */
export type DiyElementType = 'image' | 'cutout' | 'text';

export type DiyTransform = {
  x: number; y: number; width: number; height: number;
  rotation: number;              // 0–360
  flipX?: boolean; flipY?: boolean;
};

export type DiyBaseElement = {
  id: string; type: DiyElementType; scene: DiySceneKey;
  name: string; opacity: number; locked: boolean; visible: boolean;
  transform: DiyTransform; createdAt: string; updatedAt: string;
};

export type DiyImageElement = DiyBaseElement & {
  type: 'image' | 'cutout';
  assetId: string;
  contentMode: 'cover' | 'contain';
  outlineColor?: string; outlineCustomColor?: string;
  outlineColorSource?: 'custom' | 'preset'; outlineWidth?: number;
};

export type DiyTextElement = DiyBaseElement & {
  type: 'text';
  text: string; color: string; fontSize: number;
  fontWeight: DiyFontWeight; fontPresetKey: string;
  fontFamily?: string; align: 'left' | 'center' | 'right';
};

export type DiyElement = DiyImageElement | DiyTextElement;

export type DiyScene = { key: DiySceneKey; backgroundOpacity: number; elements: DiyElement[] };
export type DiyAsset = {
  id: string;
  fileName: string;
  /** 原图：导出与工厂链路读取，语义与现状一致。 */
  uri: string;
  /** 预览变体：最大边约 1280，仅编辑器渲染与命中使用；生成失败时回退 uri。 */
  previewUri?: string;
  mimeType?: string | null;
  width: number; height: number;
  source: 'picker' | 'bundle' | 'generated';
  kind: 'editor-image' | 'cutout-result';
  derivedFromAssetId?: string;
  remoteId?: string; remoteUri?: string;
  createdAt: string;
};

/** 唯一可编辑事实。 */
export type DiyDocument = {
  schemaVersion: typeof DIY_DOCUMENT_SCHEMA_VERSION;
  draftId: string; createdAt: string; updatedAt: string;
  status: 'editing' | 'ready';
  product: DiyProduct;                       // 机型/效果/材质/价格（沿用现 DiyDraftProduct 字段）
  activeScene: DiySceneKey;
  scenes: Record<DiySceneKey, DiyScene>;      // 图层数组自底向顶
  assets: DiyAsset[];
  exports: DiyExportResult;                   // 见第 3 节
  pendingCutoutAssetId?: string;
  pendingCutoutSceneKey?: DiySceneKey;
  summary: DiyDocumentSummary;
};
```

**命名迁移**：对外保留 `DiyDraft` 作为 `DiyDocument` 的类型别名以保持类型语义；P7 前将 `features/order`、`features/factory-composite` 等当前消费者的 import 迁移到 `features/diy`，不保留 `features/diy-editor/**` 转发层。

## 2. 编辑命令（`features/diy/document/commands.ts`）

纯函数，签名统一为 `(doc, payload) => DiyDocument | null`（`null` 表示被规则拒绝）：

| 命令 | 载荷 | 规则 |
| --- | --- | --- |
| `addImageElement` | `{ scene, asset, transform? }` | 受 20 图层预算限制 |
| `addCutoutElement` | `{ scene, asset }` | 同上 |
| `addTextElement` | `{ scene, style }` | 同上 |
| `updateTransform` | `{ elementId, patch }` | 角度归一化；尺寸下限 `DIY_MIN_ELEMENT_SIZE` |
| `updateElementStyle` | `{ elementId, patch }` | 文字/描边字段 |
| `updateSceneOpacity` | `{ scene, opacity }` | |
| `reorderElement` | `{ elementId, to: 'front' | 'back' | index }` | 直接改数组顺序，不写 `zIndex` |
| `toggleVisible` / `toggleLocked` | `{ elementId }` | |
| `removeElement` | `{ elementId }` | |
| `duplicateElement` | `{ elementId }` | 新 id、偏移少量 |
| `flipElement` | `{ elementId, axis }` | 翻转与临时 transform 原子合并 |
| `toggleFillImage` | `{ elementId }` | cover ⇄ contain |
| `setActiveScene` | `{ scene }` | 双层步骤 2 不能编辑步骤 1 图层（在查询层约束） |
| `replaceAssetWithCutout` | `{ elementId, asset }` | 抠图确认后替换 |

手势事务仅持有 draftId/storageSession/elementId/scene 身份，临时 transform/textScale 独立存储，结束经统一命令提交；不克隆整份文档。2026-10-21 已移除新领域 undo/redo 历史栈及其公开接口。旧领域参考代码保留至 S7-I 删除门禁。

**查询与命中**（`features/diy/document/queries.ts`）：

```ts
/** 图层数组自顶向底命中测试；返回命中元素 id，未命中返回 null。 */
export function hitTestElement(
  doc: DiyDocument,
  sceneKey: DiySceneKey,
  point: { x: number; y: number },
): string | null;

/** 元素计数 / 摘要 / 排序后的图层列表。 */
export function getSortedElements(scene: DiyScene): DiyElement[];
export function getDiyElementCount(doc: DiyDocument): number;
export function buildDiyDocumentSummary(doc: DiyDocument): DiyDocumentSummary;
```

`hitTestElement` 同时被 RNGH 命中手势与降级 Pressable 覆盖层使用，必须可脱离 React 单测。

## 3. 导出契约（`features/diy/export/`）

当前显示与导出规则（优先于下方历史实施说明）：

- `hasDiyPreviewContent`：双层任一场景有可见内容即可打开预览；单层检查前景，完全空白仍阻断。首页、总览和精调使用相同门禁。
- 双层提交缺背景或前景时，先确认该场景以纯透明制作；取消不导出，确认后仍生成完整双层制作文件。提交只保存制作文件并进入订单确认，不创建订单或支付。
- `shouldShowDiyRingLayer` 由磁吸款式与磁环资源决定，不依赖设计内容。总览、精调、首页预览与成品合成保持一致；单层磁环位于设计上方，双层位于背景和前景之间，独立印刷纹理不叠磁环。
- 参考背景透明度仅用于精调，总览与过渡占位始终显示完整背景。SVG 主设计仅按机型 Alpha 蒙版裁切，不重复套用线稿内侧圆角；内轮廓继续服务越界辅助层。
- 制作缓存版本为 `print-v6-ring`，展示缓存为 `preview-v4-ring`，拒绝复用旧成图；草稿 schema、存储键及原生接口保持不变。

2026-10-15 S7-A：运行时 DiyDraft 已是 DiyDocument 的类型别名，导出结果统一嵌套在 exports；仅存储 DTO DiyStoredDraft 保留原平铺 JSON，由 mapping.ts 往返。snapshot.ts 已接入 ExportSnapshot { draft, craftMode, assetUris, signature }、buildPrintExportPlan 和公开的 createExportSignature。preview-plan.ts 生成活动场景与画质像素计划，原生执行位于唯一 workspace 导出 Hook。印刷结果附 expectedExportSignature/isExportCancelled，只用于内存保存门禁，不进入持久化字段；预览结果使用 imageUri/backgroundTextureUri/foregroundTextureUri 与快照元数据，不含 printImg。H2 已在保存入口/队首核对版本，写盘中编辑补写最新会话且不回填旧状态。下列快照形状、统一 runExport 门面及完整素材字节/派生变体集合仍是目标，不能把当前 RN 镜像导出描述成已切 SVG 导出。

```ts
/** 不可变导出输入：只由 DiyDocument 派生。 */
export type ExportSnapshot = {
  draftId: string;
  craftMode: DiyCraftMode;
  scenes: Record<DiySceneKey, DiyScene>;
  assets: Record<string, string>;            // assetId → 本地 uri
  flippedVariantKeys: string[];              // 必须就绪的翻转 PNG 变体
  product: DiyProduct;
};

export type DiyExportPurpose = 'preview' | 'print';

/** 一次导出的用途、尺寸口径和输出层。 */
export type ExportPlan = {
  purpose: DiyExportPurpose;
  layers: Array<'composite' | 'background' | 'foreground'>;
  /** preview 使用画质上限；print 使用线稿实际像素。 */
  target: 'render-quality' | 'line-art-pixels';
  /** 仅 print 写回草稿的印刷图与最终预览；preview 只创建内存会话纹理。 */
  persistResult: boolean;
};

export type DiyExportResult = {
  renderedPreviewUri?: string; renderedPreviewRemoteUri?: string;
  printImg1Uri?: string; printImg1RemoteUri?: string;
  printImg2Uri?: string; printImg2RemoteUri?: string;
  factoryCompositeStatus?: 'idle' | 'generating' | 'ready' | 'failed';
  factoryCompositeImg1Uri?: string; factoryCompositeImg2Uri?: string;
  factoryCompositeGeneratedAt?: string; factoryCompositeError?: string;
  // 历史 factoryTif* 状态、路径、时间、模板与错误字段原样保留，见实际类型。
};

/** 仅当前 Preview Session 使用，不写入草稿、订单或工厂图字段。 */
export type DiyPreviewExportResult = {
  backgroundTextureUri?: string;
  foregroundTextureUri?: string;
  foregroundTextureUnderRing?: boolean;
};

export function buildExportPlan(craftMode: DiyCraftMode, purpose: DiyExportPurpose): ExportPlan;
export function buildExportSnapshot(doc: DiyDocument, assetUris: Record<string, string>): ExportSnapshot;
export async function runExport(
  snapshot: ExportSnapshot,
  plan: ExportPlan,
): Promise<DiyExportResult | DiyPreviewExportResult>;
```

**不变量**：`preview` 只生成当前预览所需的临时纹理，结果只写入 `PreviewSession`，不得回退旧纹理或新增草稿字段；`print` 的单层 `printImg1` 必存在、双层 `printImg1` + `printImg2` 必存在，继续供订单与工厂图使用。`runExport` 必须先 await `flippedVariantKeys` 全部就绪再截图；失败、取消或请求 token 失效都必须释放提交态，且不得写入过期结果。

## 4. 持久化契约（`features/diy/draft/`）

| 项 | 值 |
| --- | --- |
| 目标验收结构版本 key | `@keaiji/diy-v3/schema-version` |
| 目标验收索引 key | `@keaiji/diy-v3/draft-index` |
| 目标验收激活草稿 key | `@keaiji/diy-v3/active-draft-id` |
| 目标验收草稿目录 | `diy-documents-v3/`（FileSystem；Web 走 AsyncStorage） |

以上均为待实现契约。v3 页面不得复用旧 key 或 `diy-drafts/`，2026-10-21 用户确认无需兼容旧草稿，允许直接清理已知旧 DIY 草稿空间；不清理账户、订单或当前有效 v3 草稿。此约束取代此前必须保留旧草稿的要求，旧代码删除仍遵守消费者迁移与验收门禁。

新模块对外使用：`createDiyDocument`、`resolveDiyDocumentSession`、`loadDiyDocument`、`saveDiyDocument`、`readDiyDraftIndex`、`deleteDiyDocument`、`clearAllDiyDrafts` 与激活草稿读写函数；不反向调用旧 repository。

## 5. 路由与预览会话契约

**路由参数**（保持轻量，不传图/草稿）：

| 路由 | 参数 |
| --- | --- |
| `/diy-editor` | `draftId?`、`model?`、`brand?`、`openCutoutGuide?` |
| `/diy-image-crop` | 现有裁剪参数（draftId、assetId、scene、宽高）不变 |
| `/design-preview` | `sessionId` |

**预览会话**（`features/diy/preview/`）：

```ts
export type DiyPreviewTextureInput = {
  craftMode: DiyCraftMode;
  activeScene?: DiySceneKey;        // 新增：编辑器入口必传
  renderQuality?: Case3dRenderQuality;  // 新增：决定纹理上限（1536 / 1024）
  printImg1Uri?: string; printImg2Uri?: string;
  hasForegroundContent?: boolean;
};

export function buildDiyPreviewTextures(input: DiyPreviewTextureInput): DiyPreviewTextures;
export function createDiyPreviewSession(payload: DiyPreviewSessionPayload): string;
export function readDiyPreviewSession(sessionId?: string | null): DiyPreviewSessionPayload | null;
export function deleteDiyPreviewSession(sessionId?: string | null): void;
```

映射规则：

| `activeScene` | 传入 Viewer 的纹理 |
| --- | --- |
| `background` | 仅 `backgroundTextureUri` |
| `foreground` | `backgroundTextureUri` + `foregroundTextureUri` |
| 未传（`craft` 草稿入口） | 单层 `foregroundTextureUri=printImg1`；双层按内容决定 |

**统一入口**（`features/diy/preview/use-diy-preview-entry.ts`）：

```ts
export type DiyPreviewSource = 'editor' | 'craft';

export type DiyPreviewEntryInput = {
  source: DiyPreviewSource;
  draft: DiyDocument;
  /** 仅 editor 入口传；决定预览只展示哪一层。 */
  activeScene?: DiySceneKey;
  renderQuality?: Case3dRenderQuality;
};

export type DiyPreviewEntryResult = {
  sessionId: string;
  /** 纹理生成阶段是否仍在进行；editor 入口生成完成后才返回可跳转的 sessionId。 */
  loading: boolean;
  error?: Error;
};

/** 两个 DIY 草稿入口共用；editor 现场生成预览纹理，craft 复用已存图。 */
export function useDiyPreviewEntry(input: DiyPreviewEntryInput): DiyPreviewEntryResult;
```

**命中组件契约**（`components/screens/craft/diy/canvas/diy-canvas-hit-area.tsx`）：

```ts
export type DiyCanvasHitAreaProps = {
  /** 默认 'gesture'：RNGH 手势命中；'fallback'：单一全画布 Pressable 承载同一套数学命中。 */
  variant?: 'gesture' | 'fallback';
  document: DiyDocument;
  sceneKey: DiySceneKey;
  onHitElement: (elementId: string) => void;
  onPressEmpty: () => void;
};
```

## 6. 配置常量（`features/diy/document/constants.ts`）

保持现值不变：`DIY_CANVAS_WIDTH=220`、`DIY_CANVAS_HEIGHT=460`、`DIY_MIN_ELEMENT_SIZE=36`、`DIY_MAX_ELEMENT_SCALE=3`、`DIY_IMAGE_OVERFLOW_RATIO=1.2`、`DIY_MIN_VISIBLE_EDGE=24`、`DIY_DEFAULT_DUAL_BACKGROUND_OPACITY=0.5`、字号/透明度/描边档位。

`DIY_MAX_TOTAL_ELEMENTS` 由当前 `24` 调整为目标 `20`（背景与前景共享预算，提示文案由常量插值）。这是已经确认的产品规则变化，不是运行时根据设备性能静默降级；新增、复制、裁剪回写和其他增加元素的命令必须执行同一校验。

新增：`DIY_EXPORT_MAX_ATTEMPTS = Platform.OS === 'android' ? 3 : 2`（把现状硬编码提为常量）。

## H2/H3 当前执行边界（2026-10-14）

- 保存/提交：expectedExportSignature 取截图快照签名，isExportCancelled 捕获所属请求代次；参数不写 JSON。静默保存到写入队首才读取同步 draftRef。已开始原生保存不可撤销，补写失败/进程被杀不保证原子回滚。
- 预览：activeScene 由编辑器总览和精调入口统一传入，双层 background 只传 backgroundTextureUri；foreground/未传沿用完整映射。首页及订单不传 activeScene，沿用已保存印刷图。默认画质与 Runtime 配置一致；不同画质复用同一纹理最大边常量。
- Session 实际函数仍为 createPreviewSession/readPreviewSession/deletePreviewSession；createPreviewSession(payload, dispose?) 可选清理函数只在内存保存，不进入路由。编辑器传清理函数，首页不传；删除先移除条目再释放，重复删除幂等。预览页离开释放临时纹理，effect 重放不提前删同一会话。
- 编辑器实时预览失败提示重试，不回退旧持久图；保留受限尺寸 composite 供无模型/模型失败的平面降级，背景场景 composite 同样排除前景。所有临时图只归 Session，不能拿来回填印刷字段。

## 2026-10-14 H4 画布变体内部生命周期

- canvas-preview-cache / flipped-image-cache 的调用签名保持不变；共同依赖 image/canvas-variant-cache.ts，使用同一原生队列和会话内尺寸缓存。预览输出仍只在内存中，不新增 assets[].previewUri 字段。
- retainDiyCanvasVariants() 返回幂等释放函数，由画布资源 Hook 的 effect 持有。最后宿主卸载后微任务清理生成文件与缓存；同帧重挂保留。退出后的旧任务拒绝，已启动 native 输出晚到时删除，新会话仍等待原生尾任务，不能并行绕过。
- 普通预览仍为长边 1024 PNG，翻转仍为长边 1536 PNG；小图不放大，印刷 RN 路径仍读原图。失败继续沿已有画布回退/就绪规则处理，未引入持久缓存或原图字节锁。

## 2026-10-14 H4 持久素材预览契约

- assets[].uri 为原图；可选 previewUri 为当前草稿 assets/<assetId>_preview.png，长边 1024、等比 PNG。原图 width/height 与 MIME 不改。小图、Web、生成失败可不包含 previewUri，不强制迁移现存草稿。
- draft/asset-preview.ts 在复制原图后生成并复制预览；temporary cache 只持有源临时图，持久副本由草稿目录持有。恢复缺失副本则移除字段；duplicate 必须复制到新草稿，失败则省略字段，不能复用源设计的预览路径；remove/clear/delete 清理草稿私有文件。
- workspace 的 assetUriMap 保持原图供抠图处理；canvasAssetUriMap 优先 previewUri，供总览、精调、图层缩略图。export/snapshot.assetUris 始终取原图，印刷及独立 3D 纹理截图不会使用低清显示 map。native API、存储键、schemaVersion、工厂双图和内存 preview session 契约不变。
