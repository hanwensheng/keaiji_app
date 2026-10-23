# 3D 接口说明

## React 兼容接口

以下导出名称和现有 Props 语义保持不变：

- `PhoneCaseDesignPreview`
- `PhoneCaseModelViewer`
- `PhoneCaseEffectStageViewer`
- `PhoneCaseEffectStageModel`
- `preloadPhoneCaseViewerBundle`
- `loadPhoneCaseViewerBundleSource`
- `hasLoadedPhoneCaseViewerPreview`

业务层仍只接收 `loading | loaded | failed`。`baseTextureUri`、`caseMaterialTextureUri` 和 `maskTextureUri` 继续归 2D 降级层使用；DIY Runtime 使用背景、前景和磁环纹理。

## Bridge 协议 v1

每条消息包含 `requestId`。

Host 到 Runtime：

- `case3d:command`：`pause`、`resume`、`reset`、`dispose`。
- `case3d:set-active`：舞台切换活动模型。
- `case3d:update-options`：运行期更新取景（`cameraFitScale` / `modelViewportOffsetX`，会重新取景）与显示模式（切换背景与网格）。**不支持画质运行期变更**：画质会改变原生纹理预处理上限与已生成的 CanvasTexture，必须由 Host 重建请求与会话，因此载荷中不含 `renderQuality`。

Runtime 到 Host：

- `case3d:loading`、`case3d:model-loaded`。
- `case3d:stage-ready`、`case3d:stage-model-loading`、`case3d:stage-model-loaded`、`case3d:stage-model-error`。
- `case3d:double-press`、`case3d:disposed`。
- `case3d:quality-profile`：每个 App 进程只记录首个会话的最终档位、CSS 视口、Drawing Buffer、设备 DPR、手势降质开关、纹理上限、各向异性和抗锯齿，用于双端画质诊断。
- `case3d:error`：错误类别为 `bundle/model/texture/contract/timeout/webview/webgl`。

文件入口下的 Runtime 启动：入口文档只写轻量配置（`window.__case3dConfig`）并按 `<script src>` 引入 Bundle 脚本文件，Bundle 定义 `Case3dViewerRuntime` 后由 `bootstrap()` 读取配置启动。`createRuntime(config)` 保留，供测试与内联回退路径使用。

## 模型与纹理契约

- DIY 模型继续以小写规范名 `background`、`foreground` 作为可贴图 Mesh。
- 单层纹理映射到 `foreground`。
- DIY 背景材质不参与深度测试，避免位于手机背板内部的背景印刷面被不透明机身遮挡（如 iPhone 14 摄像头左侧、顶部）。覆盖仍受原网格轮廓、镜头开孔、Alpha 与 `FrontSide` 限制；前景保留深度测试，背景/前景的原有几何与间距不变。此规则只作用于 DIY 材质替换，不改变作者原样模型或效果舞台。
- 双层纹理分别映射到 `background`、`foreground`；只有背景内容时沿用现有前景可见面兜底。
- 磁环根据 `foregroundTextureUnderRing` 决定与用户前景的叠放顺序。
- `renderModelAsAuthored=true` 时保留 GLB 自带材质和纹理，不执行 DIY 材质替换。
- 模型或纹理损坏、缺少必要可打印 Mesh 时进入失败状态，由 `PhoneCaseDesignPreview` 切换现有 2D 预览。

`renderQuality` 同时控制 WebGL 像素密度、抗锯齿、纹理最长边和各向异性等级；当前 Runtime 不创建阴影。当前档位为：`custom=2048px/2x`（旧查看器高清参数兼容档）、`high=1536px/2x`、`balanced=1536px/1.5x`、`performance/low=1024px/1x`。档位像素密度只受工程硬边界约束，不再取设备 `devicePixelRatio` 的较小值。

档位不是任意数值接口，业务调用方只能选择上述枚举。呈现效果中心模型使用页面显式 `activeRenderQuality`，未传入时使用全局默认；设备能力启发式不得覆盖该值。手势期间是否临时降质由 `INTERACTION_QUALITY_REDUCTION_ENABLED` 全局控制，默认关闭，不增加页面 Props。首次左右提示始终保持目标档位。需要调整档位内部数值时修改 `runtime-config.mjs`，纹理最长边同时同步到 `features/case-3d/config.ts`；完整边界见 `quality-and-tuning.md`。
