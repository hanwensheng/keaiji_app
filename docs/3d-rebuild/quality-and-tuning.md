# 3D 清晰度与 Runtime 调参指南

## 1. 配置入口

Three.js Runtime 的可调参数集中在：

- `assets/case-3d-viewer/runtime-config.mjs`
  - `DEFAULT_RENDER_QUALITY`：所有未显式选档入口的统一默认画质。
  - `INTERACTION_QUALITY_REDUCTION_ENABLED`：手势期间是否临时降低画布像素密度，默认 `false`。
  - `RENDER_QUALITY_CONFIG`：画布像素密度、纹理上限、各向异性和抗锯齿；当前 Runtime 不创建阴影。
  - `CAMERA_CONFIG`：视场角和模型取景距离。
  - `CONTROL_CONFIG`：旋转速度、阻尼、可旋转角度、交互态像素密度。
  - `READY_HINT_CONFIG`：首次左右摆动的时长、幅度和帧率；提示不改变画质。
  - `GRID_CONFIG`：网格大小、密度、位置和颜色。
  - `LIGHT_CONFIG`：环境光、主光和 PMREM 环境参数。
  - `QUALITY_TUNING_LIMITS`：当前工程允许的清晰度调参边界。
- `features/case-3d/config.ts`
  - RN 侧模型加载超时、恢复次数和纹理预处理尺寸。
  - `CASE_3D_TEXTURE_MAX_SIDE_BY_QUALITY` 必须与 Runtime 的 `textureMaxSidePx` 同步。

修改 Runtime 配置后必须执行 `npm run viewer:build`，生成物是
`assets/case-3d-viewer/case-3d-viewer.bundle`。只改源码、不更新 Bundle 不会进入 App。
黑色网格先按当前模型包围盒最低点定位为水平地面，再固定到相机视图；不要把它挂到模型节点或旋转成模型背板。

## 2. 清晰度由哪些变量共同决定

清晰度不是单一数值，至少受以下四层限制：

1. **源图片尺寸**：原图只有 800px 时，把上限改成 2048px 只会放大像素，不会产生真实细节。
2. **纹理最长边 `textureMaxSidePx`**：决定原生缩图和 Runtime CanvasTexture 最多保留多少图片像素。
3. **画布像素密度 `pixelRatio`**：决定 CSS 视口对应的 WebGL Drawing Buffer 尺寸。当前按画质档直接应用，不再受 WebView 上报的设备 DPR 静默限制。
4. **模型 UV 使用率与观察角度**：图片只占一部分 UV 时，有效纹理像素会继续减少；斜视角则由 `textureAnisotropy` 改善。

因此“最清晰”应同时满足：源图足够大、纹理没有被过度缩小、画布像素密度接近设备屏幕密度、GPU 能稳定渲染。单独把任意一个数值拉高通常不会线性提升观感。

## 3. 当前档位与清晰度范围

| 档位 | 纹理最长边 | 像素密度上限 | 各向异性 | 使用场景 |
| --- | ---: | ---: | ---: | --- |
| `custom` | 2048px | 2 | 8 | 旧查看器高清参数兼容档；等级高于默认档，用于截图检查，必须验证内存与帧率 |
| `high` | 1536px | 2 | 1 | 当前默认；高性能设备日常预览 |
| `balanced` | 1536px | 1.5 | 4 | 清晰度与稳定性折中 |
| `performance` | 1024px | 1 | 2 | 性能敏感设备或多模型舞台 |
| `low` | 1024px | 1 | 1 | 最保守的兼容档 |

当前工程边界：

- `textureMaxSidePx`
  - 硬下限：512px，仅允许极端低端机降级使用。
  - 产品建议下限：1024px；再低时手机壳大面积图片通常会明显模糊。
  - 当前默认档（`high`）值：1536px；最高档（`custom`）2048px。
  - 当前硬上限：2048px。未经双端连续进出压力测试，不得继续提高。
- `pixelRatio`
  - 硬下限：0.75，仅允许临时降级。
  - 产品建议下限：1。
  - 当前默认档静止值：2。
  - 当前硬上限：2；Runtime 直接应用档位值，设备 DPR 只用于诊断，不参与静默降级。
- `textureAnisotropy`
  - 最小值：1，等于不增加各向异性过滤。
  - 当前建议上限：8。
  - 实际取 `min(GPU getMaxAnisotropy(), 配置值)`，所以配置 8 不代表所有设备都会使用 8。

在当前实现中，`high` 是 `DEFAULT_RENDER_QUALITY` 当前选择的全局默认档，`custom` 是等级更高的旧查看器高清兼容档；RN Host 与 WebView Runtime 共用该配置。页面明确传入档位时仍优先于默认值。画质诊断按低→高等级判断是否降级，`custom` 因此不会被误判为降级。高于 2048px/2x 不属于“继续优化清晰度”，而属于新的性能方案，需要先证明内存、GPU 和 WebView 稳定性。

`custom` 对齐旧查看器可迁移到新 Runtime 的高清参数：`pixelRatio=2`、`textureMaxSidePx=2048`、开启抗锯齿、`textureAnisotropy=8`。所有档位的首次左右提示都保持目标像素密度；手势降质由独立开关控制，不要求切换画质档。`custom` 不恢复旧查看器的阴影和持续帧循环；这两项不属于清晰度档位，且会改变新 Runtime 的性能模型。需要启用时只修改：

```js
export const DEFAULT_RENDER_QUALITY = 'custom';
```

然后执行 `npm run viewer:build`。

## 4. 如何判断调高是否有效

按以下顺序判断，避免盲目增大参数：

1. 检查进入 3D 会话的 PNG 实际尺寸。若最长边小于当前档位上限，瓶颈是源图或 DIY 导出，不是 Viewer 上限。
2. 正视模型检查文字、细线和高对比边缘。只有纹理细节模糊时才提高 `textureMaxSidePx`。
3. 若模型轮廓和网格也发虚，优先提高 `pixelRatio`；它不会增加源图片细节。
4. 正面清晰、旋转到斜面变糊时提高 `textureAnisotropy`，不要先提高纹理尺寸。
5. 每次只改一个变量，并用同一模型、同一图片、同一相机角度截图对比。

如果原始纹理尺寸已经小于目标值，或模型 UV 只分配到很小区域，提高最大值不会改善真实清晰度。

### iOS 清晰、Android 模糊时的判断顺序

1. 等待加载遮罩消失，排除 Android Canvas 显示前的隐藏 `1x` 预热阶段；首次左右提示本身保持目标画质。
2. 查看每次 App 运行只打印一次的 `[3D画质诊断]`：同档位应具有相同 `targetPixelRatio` 与 `appliedPixelRatio`，并满足 `Drawing Buffer ≈ CSS 视口 × appliedPixelRatio`。
3. 模型轮廓和网格同时发虚时，优先检查 Drawing Buffer；只有用户图片发虚时，检查源 PNG、`textureMaxSidePx` 和模型 UV 使用率。
4. 正面清晰、斜面模糊时，比较 `effectiveAnisotropy` 与 GPU 上限。
5. 上述值一致但 Android 仍模糊时，才将差异归到目标设备的 WebView/GPU 合成链路，并使用同模型、同角度真机截图继续判断；模拟器不能代替该结论。

## 5. 内存与性能判断

未压缩 RGBA 纹理的基础占用可近似计算为：

```text
宽 × 高 × 4 bytes
```

方形纹理的理论基础占用：

| 尺寸 | 单张基础占用 |
| ---: | ---: |
| 512² | 约 1 MiB |
| 1024² | 约 4 MiB |
| 1536² | 约 9 MiB |
| 2048² | 约 16 MiB |

实际峰值还包含原始解码图片、Canvas、WebGL Texture、mipmap、双层纹理和 WebView 进程开销，不能只按单张表格估算。当前代码在原生侧和 WebView 侧串行解码背景/前景/磁环，直接绘制最终 UV CanvasTexture，只创建会绑定到 Mesh 的派生纹理，并在 CanvasTexture 建立后释放原始 Three.js Texture；模型读取与这条纹理链并行，但加载峰值仍可能高于稳定态。

调高清晰度后至少验证：

- 首次加载和左右提示期间没有黑屏、OOM 或 WebView 进程终止。
- 连续旋转时 50/90/95 分位帧耗时没有明显恶化。
- 单层、双层和磁环纹理都正确；默认配置下拖动前后保持同一清晰度且不改变模型大小。
- 连续进入/退出 20 次后内存不持续单调增长，第 20 次退出不超过第 3 次退出基线 20%。
- iOS 和 Android 使用相同档位时观感一致。

## 6. 手势、灯光和其他参数

### 手势

- `rotateSpeed` 越大，同样手指位移产生的旋转角度越大；建议范围 0.8~1.6。
- `dampingFactor` 越大，惯性衰减越快；建议范围 0.05~0.12。
- `INTERACTION_QUALITY_REDUCTION_ENABLED=false` 是当前默认：手势开始和结束都保持所选档位的像素密度。
- 首次左右摆动提示不参与降质，也不得在开始或结束时重设 Canvas；它只改变相机位置。
- 只有目标低端设备已经证明旋转帧率不足时，才把开关改为 `true`；此时 `interactionPixelRatio` 默认使用 1，松手后恢复画质档位，`custom` 可用档位内的 2 覆盖。
- 该开关是所有 3D 入口共用的开发配置，不是用户设置，也不应在页面层重复传参。
- 调整极角或方位角会改变用户可观察范围，需要检查模型背面、侧边和上下边界。

### 灯光

- `ambientIntensity` 控制整体基础亮度。
- `keyIntensity` 与 `keyPosition` 控制主高光方向和强度。
- `fillIntensity` 与 `fillPosition` 控制补光方向和强度。
- `environmentBlur` 控制 RoomEnvironment 生成时的环境模糊程度。
- 用户 DIY 图片使用 `MeshBasicMaterial` 且 `toneMapped=false`，因此灯光参数不会改变用户图片颜色；灯光只影响模型原有 PBR/Standard 材质。

灯光没有通用“最大最小清晰度”关系。过强会造成模型高光区域过曝，过弱会丢失壳体结构。调整时应使用白壳、深色壳和透明材质至少各一份模型对比，并保持用户图片颜色不变。

作者原样模型和所有舞台使用 `authored` 档：Neutral、Exposure `0.72`、Environment `0.30`、Ambient `0.25`、Key `0.35`、Fill `0.06`。DIY 动态贴图使用 `mapped` 档：ACES、Exposure `2^-0.39`、Environment `1`、Ambient `0.8`，主光和补光为 `0`。

## 7. 修改与验收步骤

1. 只修改 `runtime-config.mjs` 中目标参数；纹理尺寸变化时同步更新 RN 侧配置。
2. 执行 `npm run viewer:build`。
3. 执行 `npm run viewer:test`、`npm run lint`、`npx tsc --noEmit`。
4. 在目标真机验证首次加载、旋转、松手、前后台、失败重试和退出释放。
5. 把设备、档位、纹理实际尺寸、帧统计和内存结果补充到 `verification.md`。

`viewer:test` 会同时检查 Runtime 预设没有越过安全边界，并检查 RN 纹理预处理尺寸与 Runtime 档位一致；任何一侧单独修改都会使测试失败。
