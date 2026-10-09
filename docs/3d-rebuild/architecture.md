# 3D 重构架构

## 模块边界

```text
现有业务页面 / DIY preview session
  -> components/phone-case（兼容门面）
  -> components/case-3d（WebView Host、单模型/舞台适配器）
  -> features/case-3d（配置、协议、纹理会话）
  -> assets/case-3d-viewer（Three.js Runtime + 生成 Bundle）
```

`components/phone-case/phone-case-design-preview.tsx` 继续负责默认模型、加载提示和 2D 降级。旧单模型和舞台文件只转发公开组件，不再包含 Three.js 脚本。

## 资源链路

1. 模型继续使用 `features/app-cache/model-cache.ts`。远程模型缓存命中后传 `file://`；本地内置模型会复制到当前 WebView 可读的会话目录。
2. 背景、前景和磁环纹理在原生侧下载/读取，并按画质档压成受控尺寸 PNG：`custom=2048px`、`high/balanced=1536px`、`performance/low=1024px`。模型 I/O 与纹理处理并行，三张业务纹理在原生侧和 WebView 侧均串行解码，避免同时持有多张大图。
3. 原生端把 710KB 级 Runtime Bundle 单独写成一个按内容哈希命名的脚本文件（同一版本每个 JS 进程只写一次），每次预览只写几百字节的入口文档（配置 + `<script src>` 引用该脚本），再让 WebView 从 `file://` 启动；读取授权根为 `app-cache/`，同时覆盖模型缓存与运行时宿主目录。若文件入口在 3s 内没有启动 Runtime，本次挂载回退到内联 HTML；Web 端始终使用内联 HTML。DIY Base64 不再进入 HTML。
4. Runtime 根据 `background` / `foreground` UV 直接把所需图层绘入最终 CanvasTexture，不再先建立中间合成 Canvas；磁环沿用既有叠放规则，并使用有限各向异性过滤改善斜视角清晰度。
5. 会话结束删除派生纹理、临时模型和 Host 入口文件；孤儿清理由「每进程一次」改为有节流的有界执行（同一 JS 进程内最快每 60s 一次），覆盖入口文档、Bundle 脚本文件与纹理会话目录。共享模型/图片缓存不随组件卸载删除。

目录划分：模型/图片缓存位于 `app-cache/model-assets/`（按最后修改时间裁剪的只有这一层），3D 运行时宿主目录为 `app-cache/case3d-runtime/`，纹理会话目录为 `app-cache/model-assets/case-3d-*`。宿主目录必须与可裁剪的模型缓存分离，否则裁剪可能删掉正在使用的入口文档导致白屏。

**入口文档写入目标与 WebView 读取授权范围必须分开**：写入目标只能是宿主子目录 `app-cache/case3d-runtime/`，而 `allowingReadAccessToURL` 必须是 `app-cache/` 这一层。iOS 只按前缀判定文件授权，若把授权收窄到宿主子目录，会话纹理（`app-cache/model-assets/case-3d-*/background.png`）会以 `status 0` 读取失败；Android 的 `allowUniversalAccessFromFileURLs` 不按目录前缀限制，因此该缺陷只在 iOS 复现。

模型加载只保留 `GLTFLoader`：项目模型统一为 GLB/GLTF，FBX/OBJ/STL 三条 Loader 及其依赖已从 Bundle 移除（约减少 10% 体积）。新增模型格式必须补 Loader 并重新执行 `npm run viewer:build`。

默认业务预览读取 `runtime-config.mjs` 的 `DEFAULT_RENDER_QUALITY`，当前为 `high`（1536px，单张纹理理论基础占用约 9 MiB）；仅 `custom` 档使用 2048px（约 16 MiB），启用前必须在目标 Android 真机验证内存和帧率。档位像素密度直接决定 Drawing Buffer，不再按 WebView 的设备 DPR 静默降低。呈现效果中心模型不接受设备年份、屏宽或内存启发式的静默画质覆盖。`INTERACTION_QUALITY_REDUCTION_ENABLED` 是全局手势降质开关，当前默认关闭；首次左右提示只改变相机位置，全程保持目标像素密度且不重设 Canvas。

Android 非 `low` 档仍先用隐藏的 `1x` Canvas 完成 shader、纹理和 PMREM 预热；Runtime 升级到目标档并提交稳定帧后才显示 Canvas。iOS 直接从目标档启动。该差异只属于加载阶段，加载完成后的档位、纹理上限和 Drawing Buffer 规则保持一致。

Runtime 的画质、相机、手势、提示动画、网格与灯光参数集中维护在
`assets/case-3d-viewer/runtime-config.mjs`，Runtime 入口只消费配置，不得在渲染流程内新增同义魔法数。清晰度边界、内存估算和调参验收方法见 `quality-and-tuning.md`。

## 核心文件职责

| 文件 | 职责 |
| --- | --- |
| `assets/case-3d-viewer/runtime-config.mjs` | WebGL 画质、灯光、相机、手势、网格和动画调试参数 |
| `assets/case-3d-viewer/runtime-protocol.mjs` | Bridge 版本、请求过滤、错误分类 |
| `assets/case-3d-viewer/viewer-entry.js` | Three.js 场景、加载、贴图、渲染和释放 |
| `components/case-3d/case-3d-webview.tsx` | Bundle/HTML Host、生命周期与消息转发 |
| `components/case-3d/case-3d-model-viewer.tsx` | 单模型资源准备、状态、重试和恢复 |
| `components/case-3d/case-3d-effect-stage-viewer.tsx` | 多模型舞台、活动项与有界预加载 |
| `features/case-3d/config.ts` | RN 侧超时、恢复次数和纹理预处理上限 |
| `features/case-3d/texture-session.ts` | 临时纹理落盘、缩放和会话文件释放 |
| `features/case-3d/types.ts` | 业务接口和 Bridge 公共类型 |

## 状态与恢复

Host 状态为 `loading -> loaded | failed`。30 秒看门狗从缓存/下载和会话纹理准备开始，覆盖 WebView 初始化、模型解析与稳定首帧；超时或 Runtime 错误会主动销毁 Runtime。WebView 渲染进程终止时只自动重建一次，再次终止进入失败/2D 降级，避免无限重启。

所有消息携带 `requestId`；新请求建立后，旧 WebView 或旧模型加载的迟到消息会被忽略。

## 生命周期

页面失焦或 App 后台时主动 `dispose` 并卸载 WebView Runtime，同时清除旧加载看门狗；重新聚焦或回到前台时按当前配置重建，并由新 Runtime 的 loading 事件重新计时。组件卸载、`pagehide` 和 WebView 重建均触发幂等 `dispose`，释放：

- 模型节点、Geometry、Material、Texture 和 CanvasTexture；
- Controls、环境 RenderTarget、Grid、监听器、Timer 和 RAF；
- renderer render list、renderer 本体及 WebGL context；
- 当前会话生成的文件。

舞台优先加载活动模型，稳定显示后再串行预载邻居；只保留活动索引预加载半径内的模型。快速切换会使范围外在途任务失效，其迟到结果必须直接释放，不能重新插入 Scene。
