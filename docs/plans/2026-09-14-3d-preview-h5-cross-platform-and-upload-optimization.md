# 3D 预览 H5 化与图片资源上传优化方案

> 日期：2026-09-14  
> 适用范围：App、微信小程序及其他可承载 H5 的端  
> 文档性质：已否决的历史架构评估，不代表当前实施方向。当前方案见 `docs/3d-rebuild/`。

## 1. 背景与目标

当前 App 的 3D 预览由 React Native `WebView` 承载本地 HTML 和 Three.js Viewer Bundle。DIY 图片在 App 内导出为本地 PNG，再转成 Base64 注入本地 WebView；预览阶段不上传用户 DIY 图片。

计划改为可被 App、小程序共用的远程 H5 Viewer。远程 H5 无法直接读取 App 或小程序沙盒中的本地图片，因此需要解决纹理数据传输问题。后端反馈“每次预览都上传图片”会造成服务器压力，本方案的核心目标是：

1. 不在用户每次旋转、缩放或重新打开预览时重复上传。
2. App 尽可能保持零预览上传。
3. 小程序在必须上传时按设计版本和内容 Hash 去重。
4. 预览临时资源与正式订单资源隔离，并可在下单时转正。
5. 保持单层、双层、磁环和订单印刷图规则不变。

## 2. 当前实现边界

### 2.1 当前 App 预览链路

```text
DIY 画布
  -> 本地截图生成 renderedPreview / printImg1 / printImg2
  -> previewSessionStore 内存传递 URI
  -> PhoneCaseModelViewer
  -> 本地图片压缩并转 data:image/...;base64
  -> 本地 WebView 中 Three.js 加载 GLB 和纹理
```

关键代码：

- `components/screens/craft/diy-editor-workspace.tsx`：导出预览和印刷图。
- `features/diy-editor/preview-session.ts`：内存预览会话。
- `components/phone-case/phone-case-model-viewer.tsx`：本地 WebView、纹理转 Base64、GLB 加载和材质替换。
- `assets/phone-case-viewer/viewer-entry.js`：Three.js 运行时依赖。
- `features/phone-case/preview-texture.ts`：预览纹理尺寸限制和本地压缩。

### 2.2 当前贴图规则

- 单层：`printImg1` -> `foreground` 网格。
- 双层且存在前景：`printImg1` -> `background`，`printImg2` -> `foreground`。
- 双层只有背景：背景暂时贴到 `foreground`，并置于磁环下方。
- 磁环纹理在 H5/WebView 内与前景层合成。
- 下单时才上传预览图和印刷图；`showModel` 使用裸 GLB，不生成或上传带贴图 GLB。

## 3. H5 化后的主要改造范围

### 3.1 Viewer 运行容器

需要将以下本地注入方式改成远程 H5 URL：

- `components/phone-case/phone-case-model-viewer.tsx`
- `components/phone-case/phone-case-effect-stage-viewer.tsx`
- `buildModelHtml()`、`buildEffectStageHtml()`
- `assets/phone-case-viewer/viewer-entry.js` 及其生成 Bundle

Three.js 的 GLB 加载、UV、`background`/`foreground` 材质替换、磁环合成等核心逻辑可以迁移到独立 H5 工程，不需要重新设计渲染规则。

### 3.2 预览数据传递

当前 `previewSessionStore` 是 App 进程内存 Map，远程 H5 无法直接使用本地 URI。需要新增统一的 Viewer 协议：

```text
host:init
host:texture
viewer:ready
viewer:error
viewer:close
viewer:save
```

App 端可以通过 WebView Bridge 传递低分辨率纹理；小程序端通常需要把纹理变成可访问的 HTTPS 临时 URL。

### 3.3 生命周期与交互

需要重新处理：

- H5 首次加载和版本缓存；
- App 前后台切换；
- WebView 进程或 WebGL 上下文丢失；
- 小程序 `web-view` 返回；
- 加载失败、重试和关闭事件；
- App 与小程序差异化的登录/会话传递。

## 4. 首选方案：按设计版本和 Hash 去重

不应每次打开预览都上传。建议将预览纹理视为“内容寻址资源”：

```text
导出低分辨率预览图
  -> 计算 sha256
  -> 批量查询后端已有资源
  -> 已存在：复用 URL
  -> 不存在：只上传一次
  -> H5 使用资源 URL
```

Hash 建议按纹理角色分别记录：

- `background`
- `foreground`
- `ring`

只修改前景时，不重新上传背景；重复打开同一设计时，不产生新上传。

客户端规则：

1. 仅点击预览或提交时导出纹理，不在拖拽、缩放、旋转过程中上传。
2. 预览使用 1024～1536 像素级低分辨率图，原始印刷图只保留给下单流程。
3. 设计版本不变时复用 Hash 和 URL。
4. 新预览请求替换旧请求时取消未完成上传。
5. 预览资源设置短 TTL，例如 1～24 小时。
6. 下单时将临时资源转为正式订单资源，避免重复上传。

## 5. App 端的零上传方案

App 仍可采用远程 H5，但不上传 DIY 纹理：

```text
App 本地生成低分辨率纹理
  -> WebView Bridge 传给 H5
  -> H5 创建 Blob/ObjectURL
  -> Three.js 贴图
```

限制和要求：

- 不传生产分辨率图片；
- Base64 或二进制消息需要有大小上限；
- 大图片必要时分块传输；
- H5 关闭时释放 Blob/ObjectURL；
- 首次加载仍只下载 GLB 和 H5 代码，不上传用户图片。

该方案适合 App，但不能自然解决小程序远程 H5 读取本地沙盒文件的问题。

## 6. 小程序端方案比较

### 6.1 推荐：临时上传 + Hash 去重

小程序端第一次使用某个设计版本时上传低分辨率纹理；后续预览复用资源 URL。资源设置过期时间，未下单资源由后端定时清理。

效果：不是“每次预览上传”，而是“每个设计版本最多上传一次/每个纹理”。

### 6.2 Base64/Bridge 传输

可以尝试从小程序向 H5 传低分辨率 Base64，但受消息大小、内存和基础库版本限制，不建议作为主路径。可作为小图片或失败兜底。

### 6.3 小程序独立 3D Viewer

小程序使用自己的 WebGL/Canvas Viewer，可读取小程序本地文件并避免上传。但这会维护第二套渲染实现，带来 GLB 兼容、贴图规则、性能和视觉一致性成本，不建议作为本次迁移的首选。

## 7. 后端配合要求

### 7.1 资源去重接口

建议增加批量查询接口：

```text
POST /v1/preview-assets/resolve
```

请求示例：

```json
{
  "assets": [
    {
      "sha256": "...",
      "role": "background",
      "size": 123456,
      "contentType": "image/png"
    }
  ]
}
```

返回每个资源是否已存在；不存在的资源返回 OSS 签名上传信息。

### 7.2 预览会话

建议使用短期 `previewSession`，不要把大量 Base64 放进 URL：

```text
POST /v1/preview-sessions
```

会话至少应包含：模型标识、纹理资源 ID、单/双层模式、材质/效果、过期时间和用户/设备绑定信息。

### 7.3 临时资源生命周期

后端需要支持：

- `purpose=preview` 资源标识；
- 过期时间和自动清理；
- 用户、设备或预览会话绑定；
- 预览资源转正式订单资源；
- 预览和正式订单资源分开统计；
- OSS/CDN 直传和直读，不让业务服务器中转大文件。

### 7.4 模型和 CDN 配置

模型及纹理域名需要：

- HTTPS；
- 正确的 `Content-Type`；
- CORS；
- GLB Range 请求；
- CDN 缓存和版本 Hash；
- 保持模型网格名 `background`、`foreground` 和既有 UV 规范。

### 7.5 多端身份

App 和小程序不应共享长期 Token。建议：

- App 通过 Bridge 传一次性短期凭证；
- 小程序通过登录 code 换取 H5 会话；
- H5 只使用短期 Session；
- 不在 URL 中放长期 Token。

## 8. 其他长期方案

### 8.1 上传原始素材 + 设计 JSON

不上传每次合成图，而是保存原始素材和图层参数：位置、缩放、旋转、层级、透明度、文字和贴纸配置。H5 根据设计 JSON 实时合成。

优点是跨端可恢复、资源复用率高；缺点是需要让 RN 编辑器和 H5 使用同一套渲染规则，字体、裁剪、透明边缘和像素比例都容易产生差异，属于较大规模的长期重构。

### 8.2 服务端生成 3D 预览

客户端提交设计参数，由服务器生成预览图或贴图。不建议作为主方案，因为会把 GPU/图片处理压力转移到服务器，并增加等待、队列和失败重试。

## 9. 推荐落地架构

```text
H5 Viewer Core
  Three.js + GLB + 纹理合成 + 手势
          ↑
      Viewer SDK / 协议
       ↑             ↑
 App Adapter       小程序 Adapter
 本地 Bridge        Hash 去重临时 URL
```

推荐采用混合策略：

```text
App：低分辨率本地纹理 -> Bridge -> H5，预览零上传
小程序：低分辨率纹理 -> Hash 去重上传一次 -> H5 使用临时 URL
下单：临时资源转正式资源，缺失时才补传
```

## 10. 风险与验证标准

### 主要风险

- WebView、微信小程序 WebView 的 WebGL 能力不同；
- 远程 H5 首次加载比本地 Bundle 慢；
- 低端 Android 的 GLB/纹理显存不足；
- H5、App、小程序通信协议版本不一致；
- 临时资源清理过早导致预览失效；
- 预览资源和订单资源权限边界不清；
- 同一设计的 RN 与 H5 纹理裁剪、UV 和磁环位置不一致。

### 验证标准

1. App 同一设计连续打开预览 10 次，预览上传次数为 0。
2. 小程序同一设计连续打开预览 10 次，每个纹理最多上传一次。
3. 只修改前景时不重新上传背景。
4. 单层、双层、磁环贴图与当前 App 结果一致。
5. H5 资源过期后显示明确错误并支持重试。
6. 下单可以复用预览资源，不能因为预览上传失败而破坏正式下单链路。
7. iOS、Android、小程序分别验证首次加载、切换模型、前后台、返回、失败重试和低端设备内存表现。
8. 统计签名接口请求数、OSS PUT 次数、资源存储量、CDN 下载量和 H5 加载失败率。

## 11. 最终建议

不要采用“每次预览都上传完整图片”的方案。优先采用：

1. App 端使用 Bridge 传低分辨率纹理，预览零上传。
2. 小程序端采用低分辨率纹理 + SHA-256 去重 + 短期临时资源。
3. 后端提供批量 Hash 查询、临时资源清理和下单转正能力。
4. H5 Viewer 与宿主适配层分离，App 和小程序只共享渲染核心和消息协议。

如果产品最终要求所有端都完全零上传，则必须接受传输 Base64/二进制的限制，或为小程序维护独立 Viewer；这两种方案都不如“App 零上传 + 小程序按版本上传一次”的混合方案稳妥。
