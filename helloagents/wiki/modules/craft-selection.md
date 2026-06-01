# 模块：工艺选择链路

## 入口文件

- `components/screens/craft/select-craft-screen.tsx`
- `components/screens/craft/select-device-model-screen.tsx`
- `components/screens/craft/select-effect-screen.tsx`
- `components/screens/craft/effect-model-preview-screen.tsx`
- `components/screens/craft/select-material-screen.tsx`
- `components/select/selection-option-page.tsx`

## 三步链路

1. 选择手机型号。
2. 选择呈现效果。
3. 选择手机壳材质。
4. DIY 图片设计。

## 效果选择

- 数据来自 `/v1/bizPrintEffect/findAllBySearch`。
- 确认时通过 `updateDraftCraftMode` 和 `updateDraftProductSelection` 写回草稿。
- 工艺模式由效果 key/label 推断为 `single` 或 `dual`。
- 效果预览页 `EffectModelPreviewScreen` 加载期间显示 ActivityIndicator 和“正在加载效果预览...”文案，避免白屏。

## 材质选择

- 数据来自 `/v1/bizPhoneCase/findAllBySearch`。
- 必须先选择呈现效果；否则：
  - 工艺页点击材质卡片时 toast “请先选择呈现效果”。
  - 直接进入 `SelectMaterialScreen` 时若草稿无效果选择，会 `router.replace('/home')`。
- 材质价格：
  - 普通壳：`casePrice`
  - 磁环：`casePrice + ringPrice`
- 材质图片使用所选预览图写入 `caseMaterialImageUri`。

## 工艺页提交订单

- `handleOpenSubmitConfirm` 要求已登录且已生成下单图。
- 未进入编辑器提交设计时，提示“请先进入编辑器点击提交设计，生成下单图”。
- `handleSubmitOrder` 只保存当前 `renderedPreviewUri`，不修改草稿状态。
- 跳转 `/order-confirm?draftId=...` 后由订单确认页创建订单和支付。

## 预览

- 工艺页“预览”使用 `createPreviewSession` 写入临时 session。
- 预览参数包含：
  - `modelUrl`
  - `baseTextureUri`
  - `caseMaterialTextureUri`
  - `maskTextureUri`
  - 双层模式下的 `backgroundTextureUri` 和 `foregroundTextureUri`

