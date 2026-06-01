# 数据模型

## CatalogBrand

来源：`features/catalog/types.ts`

```ts
type CatalogBrand = {
  id?: string;
  key: string;
  label: string;
  logoUri?: string;
  sort?: number;
};
```

字段约定：

- `logoUri` 来自接口字段 `brandLogo`。
- 创建/更新草稿时写入 `DiyDraftProduct.brandLogoUri`。

## DiyDraft

来源：`features/diy-editor/types.ts`

```ts
type DiyDraft = {
  schemaVersion: number;
  draftId: string;
  createdAt: string;
  updatedAt: string;
  status: 'editing' | 'ready';
  product: DiyDraftProduct;
  activeScene: 'background' | 'foreground';
  scenes: Record<'background' | 'foreground', DiyScene>;
  assets: DiyDraftAsset[];
  renderedPreviewUri?: string;
  renderedPreviewRemoteUri?: string;
  printImg1Uri?: string;
  printImg1RemoteUri?: string;
  printImg2Uri?: string;
  printImg2RemoteUri?: string;
  pendingCutoutAssetId?: string;
  summary: DiyDraftSummary;
};
```

重要注意：

- 当前业务不依赖 `status: 'ready'` 进入“我的设计”。
- 编辑器提交设计不再写 `status = 'ready'`。
- 订单确认前保存预览图，也不写 `status = 'ready'`。
- `summary` 每次保存草稿时由 `buildDraftSummary` 重建。

## DiyDraftProduct

关键字段：

- `brandId`、`brandName`、`brandLogoUri`
- `modelId`、`modelName`
- `caseBaseImageUri`、`caseBackImageUri`
- `caseMaterialImageUri`
- `caseLineImageUri`、`caseMaskImageUri`
- `caseModelGlbUri`
- `craftMode: 'single' | 'dual'`
- `effectKey/effectId/effectLabel/effectPrice`
- `materialKey/materialId/materialLabel`
- `materialCasePrice/materialRingPrice/materialPrice`
- `materialVariantKey/materialVariantLabel`

## DiyDraftIndexItem

本地草稿索引用于首页顶部草稿 tab。

```ts
type DiyDraftIndexItem = {
  draftId: string;
  brandName?: string;
  brandLogoUri?: string;
  modelName: string;
  updatedAt: string;
  status: 'editing' | 'ready';
  hasEditorContent: boolean;
  coverPreviewUri?: string;
};
```

首页分类规则：

- `pendingDraftItems = indexItems.filter(item => !paidDraftIds.has(item.draftId))`
- `paidDraftItems = indexItems.filter(item => paidDraftIds.has(item.draftId))`
- `paidDraftIds` 只能来自已支付订单。

## OrderRecord

来源：`features/order/types.ts`

```ts
type OrderRecord = {
  remoteId?: string;
  orderId: string;
  orderNo: string;
  status: OrderStatus;
  quantity: number;
  product: OrderProductSnapshot;
  address?: OrderAddressSnapshot;
  goodsAmount: number;
  shippingFee: number;
  couponDiscount: number;
  payableAmount: number;
  paymentMethod: 'wechat';
  paymentDeadlineAt?: string;
  refundDeadlineAt?: string;
  estimatedDeliveryText?: string;
  logisticsSummary?: string;
  createdAt: string;
  paidAt?: string;
  shippedAt?: string;
  completedAt?: string;
  updatedAt: string;
};
```

订单状态：

- `pending-payment`
- `pending-shipment`
- `pending-receive`
- `completed`
- `cancelled`
- `closed`

## OrderProductSnapshot

订单商品快照必须带 `draftId`，这样支付成功后才能把对应草稿展示到“我的设计”。

关键字段：

- `draftId`
- `previewUri`
- `caseBackImageUri`
- `caseMaterialImageUri`
- `caseMaskImageUri`
- `caseModelGlbUri`
- `backgroundTextureUri`
- `backgroundLayerOpacity`
- `foregroundTextureUri`
- `modelName`
- `effectLabel/materialLabel`
- 价格字段

