# App 端工厂 TIFF 合成需求说明

## 背景

工厂需要用于生产的 TIFF 设计文件。当前 App 已能在 DIY 编辑器内生成下单用 PNG：

- 单层：`printImg1Uri` 为最终印刷图。
- 双层：`printImg1Uri` 为背景图，`printImg2Uri` 为前景图。

本次先在 App 端临时内置一份 `17PROMAX.tif` 模板，验证本地生成工厂 TIFF 的能力。后续模板文件、机型映射、精确坐标和订单字段会从接口补齐。

## 当前模板结论

- 临时模板：`assets/factory-tiff/17PROMAX.tif`。
- 模板尺寸：`2367 x 5000`。
- 模板分辨率：`600dpi`。
- 当前所有机型先共用该模板。
- 移动端合成使用同尺寸扁平模板图和透明 guides 覆盖层，最终输出扁平可打印 TIFF，不保留 Photoshop 可编辑图层。

## V1 规则

- TIFF 合成能力集中在 `features/factory-tiff/`，页面和订单仓库不得直接操作模板路径、坐标或原生模块。
- 进入订单确认页后后台异步合成 TIFF，不阻塞页面展示。
- TIFF 合成成功前，用户点击“立即支付”只提示 `工厂文件合成中，请稍后再试`，不创建订单、不拉起微信支付。
- 本版只生成本地 `factoryTifUri`，不上传、不传订单接口字段。
- 单层使用 `printImg1Uri`，合成到可见外圈绿色线范围：`x=241, y=205, width=1886, height=3902`。
- 双层使用 `printImg1Uri` 作为背景图、`printImg2Uri` 作为前景图。
- 双层背景图最终合成透明度必须是 `100%`。DIY 编辑器里的透明度只用于编辑阶段区分显示效果，不影响模型提交、订单确认页预览和 TIFF 合成。

## 草稿字段

草稿根对象增加以下可选字段：

```ts
factoryTifStatus?: 'idle' | 'generating' | 'ready' | 'failed';
factoryTifUri?: string;
factoryTifGeneratedAt?: string;
factoryTifTemplateKey?: string;
factoryTifError?: string;
```

这些字段只由 `features/factory-tiff` 读写。

## 后续待接入

- 后端下发每个机型对应的 TIFF 模板文件或模板字段。
- 后端明确订单接口用于接收工厂 TIFF 的字段名。
- 接入上传后，需要处理 TIFF 文件大小限制；当前本地扁平 TIFF 可能明显大于现有 PNG 上传限制。
- 如果工厂要求 Photoshop 可编辑图层，需要另起方案处理 PSD/TIFF 图层写入，不能沿用当前扁平合成能力。
