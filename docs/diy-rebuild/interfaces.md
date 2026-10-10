# DIY 公共接口与数据契约

> 本文件定义重构后的边界契约。实现方按此编码，评审方按此验收。
> 命名以 TypeScript 为准；已有外部消费方依赖的名字保持不变。

## 1. 领域数据（`features/diy/document/types.ts`）

```ts
/** 结构版本；版本变化即清空旧草稿。 */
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

历史（`history.ts`）：`push(before)` / `undo()` / `redo()`，上限沿用现有快照数量。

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
  coverPreviewUri?: string; renderedPreviewUri?: string; renderedPreviewRemoteUri?: string;
  printImg1Uri?: string; printImg1RemoteUri?: string;
  printImg2Uri?: string; printImg2RemoteUri?: string;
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
| 结构版本 key | `@keaiji/diy-draft-schema-version`（版本变化即清空旧草稿） |
| 索引 key | `@keaiji/diy-draft-index` |
| 激活草稿 key | `@keaiji/diy-active-draft-id` |
| 草稿目录 | `diy-drafts/`（FileSystem；Web 走 AsyncStorage） |

对外函数（签名不变）：`createDiyDraft`、`loadOrCreateDiyDraft`、`resolveDiyDraftSession`、`loadDiyDraft`、`saveDiyDraft`、`readDiyDraftIndex`、`deleteDiyDraft`、`duplicateDiyDraft`、`clearAllDiyDrafts`、`getActiveDiyDraftId`/`setActiveDiyDraftId`/`clearActiveDiyDraftId`、`updateDraftProductSelection`、`updateDraftCraftMode`、`replaceDraftDevice`、`clearDraftDesign`、`addImageAssetToDraft`、`copyPickerAssetToDraft`、`copyLocalImageToDraft`、`removeDraftAsset`、`requestSelectedImageCutout`、`replaceImageWithCutoutResult`、`storePendingCutoutAsset`、`clearPendingCutoutAsset`、`addCutoutAssetToDraft`、`syncRemoteCutoutLibrary`。

新增（仅 DIY 内部使用）：`loadDiyDocument` / `saveDiyDocument` 作为类型细化后的别名，不改变旧函数行为。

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
export function createPreviewSession(payload: PreviewSessionPayload): string;
export function readPreviewSession(sessionId?: string | null): PreviewSessionPayload | null;
export function deletePreviewSession(sessionId?: string | null): void;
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

本次调整：`DIY_MAX_TOTAL_ELEMENTS` 由 `24` 收紧为 `20`（背景与前景共享预算，提示文案由常量插值）。

新增：`DIY_EXPORT_MAX_ATTEMPTS = Platform.OS === 'android' ? 3 : 2`（把现状硬编码提为常量）。
