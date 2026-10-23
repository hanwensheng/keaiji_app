# 3D 重构验证

## 自动检查

```bash
npm run viewer:test
npm run viewer:build
npm run lint
npx tsc --noEmit
```

Bundle 必须与 `assets/case-3d-viewer/viewer-entry.js` 同步提交。连续构建两次不应产生新差异。

## 功能矩阵

- 单模型：裸壳、作者原样 GLB、单层、双层、仅背景双层、磁环。
- 舞台：首次加载、快速切换、非零索引全屏返回、邻近预加载、单模型失败重试。
- 画质：同档位双端 `appliedPixelRatio` 与 Drawing Buffer 规则一致；默认拖动前后保持目标画质；临时开启降质开关时拖动降到交互值、松手恢复。
- Android 启动：`1x` 预热期间 Canvas 不可见，目标画质稳定帧完成后才上报 loaded。
- 异常：404、弱网、损坏 GLB、损坏纹理、缺少打印 Mesh、WebView 进程终止。
- 生命周期：加载中/加载后前后台、路由返回、组件卸载、重试。
- 默认模型：`expectModel` 且远端模型为空时加载内置 iPhone 17 Pro Max。

## 双端门禁

- iOS Simulator 与 Android AVD 分别覆盖游客路线和短信账号路线。
- iOS/Android 真机用单层大图、双层大图和磁环样本连续进出 20 次；舞台切换 50 次；前后台 10 次。
- 同一模型、同一角度分别截取 iOS/Android 真机静止与拖动截图，并保存首条 `[3D画质诊断]`；模拟器截图不能替代真机清晰度结论。
- 不得出现闪退、Jetsam/OOM、渲染进程重启循环、白屏或永久 Loading。
- 第 3 次退出为内存基线，第 20 次退出后占用不得超过基线 20%，且不能持续单调增长。
- 验收记录必须注明设备、系统、构建类型、通过/失败/阻塞，静态检查不能替代真机结论。

## 当前记录

- 2026-10-23，iPhone 14 双层 DIY 上传前景后摄像头左侧/顶部留白修复：Android 真机与 iOS Simulator 的当前预览画面已核对，背景深度遮挡消失；iOS 已执行返回编辑器、重新进入 360° 和拖动旋转。Viewer 自动回归 37/37 通过，源码与 bundle 同步。设备、截图、根因、提交范围及未执行分支统一见 [本次修复与提交记录](../daily-reports/2026-10-23-DIY与预览修复提交记录.md)。这是专项验证，不替代本页完整双端门禁。
- 2026-09-28，呈现效果中心模型清晰度与首次提示闪烁修复：`node --check assets/case-3d-viewer/viewer-entry.js` 通过；`npm run viewer:test` 21/21 通过；`npm run viewer:build` 连续执行两次，产物 SHA-256 均为 `dceb32fe90dfbdb35ffdea5f5e9cc09d01a9e61ca01ea95da6c169380bafc556`；`npx tsc --noEmit` 通过；`npm run lint` 0 error（19 条仓库既有 warning）。Xiaomi 2509FPN0BC 修复后首条诊断应为 `DEFAULT=high`、`实际=high`、`requestedQuality=high`、`appliedPixelRatio=2`、`antialias=true`、`textureMaxSidePx=2048`、`是否降级=否`；CSS 视口 `400x514` 对应 Drawing Buffer 约 `800x1028`。本次会话没有技能要求的 Computer Use 工具，iOS Cindy Simulator 插件仍不可用（`IOS_SIMULATOR_PLUGIN_REQUIRED`），Android 也缺少约定的 `codex_api34_arm` AVD 和 Maestro；因此双平台 UI 路线、目标 Xiaomi 与 iOS 真机的同角度清晰度、首次提示及单双层切换闪烁检查仍未验证，不能标记为已通过。
- 2026-09-28，双端清晰度与手势开关自动检查：`node --check assets/case-3d-viewer/viewer-entry.js` 通过；`npm run viewer:test` 19/19 通过；`npm run viewer:build` 连续执行两次，产物 SHA-256 均为 `a90d52e49725e5c93d4c80c5ba1e28ec4447bce16d6461e5ebe8a7f82209efab`；`npx tsc --noEmit` 通过；`npm run lint` 0 error（19 条仓库既有 warning）。本次会话没有技能要求的 Computer Use 工具；iOS 还缺少 Cindy Simulator 插件（`IOS_SIMULATOR_PLUGIN_REQUIRED`）；Android 环境没有约定的 `codex_api34_arm`（仅发现 `Coffee-Device`、`Medium_Phone`），且未安装 Maestro。因此最终 Bundle 的双端游客/短信路线、拖动前后清晰度和同角度视觉对比仍为阻塞，不能标记为已通过；真实清晰度结论还必须在目标 Android/iOS 真机上核对首条 `[3D画质诊断]` 与同角度截图。
- 2026-09-28，iOS 本地文件读取修复自动检查：`npm run viewer:test` 16/16 通过，新增原生 Host 必须使用临时 `file://` HTML 的回归断言；`npm run viewer:build` 连续执行两次产物哈希保持一致；`npx tsc --noEmit` 通过；`npm run lint` 0 error（19 条仓库既有 warning）。当前 Cindy 会话仍缺少 iOS Simulator 插件，无法直接完成单层/双层纹理、默认模型和前后台恢复的 iOS UI 验收，这些项目不得标记为已通过。
- 2026-09-17，重构工作区自动检查：`node --check assets/case-3d-viewer/viewer-entry.js` 通过；`npm run viewer:test` 11/11 通过（含网格保持相机固定、独立水平地面的回归断言）；`npx tsc --noEmit` 通过；`npm run lint` 0 error（19 条仓库既有 warning）。Bundle 已重新生成后还需按本页门禁核对并执行模拟器/真机矩阵。
- 2026-09-17，Android ABR_LX2，Dev Client 部分验证：热重载前的 3D 实例可显示双层纹理、磁环和黑色网格，横向旋转可到侧视角；当时单进程 `TOTAL PSS` 约 883 MiB、Graphics 约 311 MiB、WebView 1 个，该读数包含 Dev Client 和整页资源，只作为压力测试关注项。随后 Metro 才完成本次最终 Bundle 热重载并回到首页，重新进入 360°View 的 ADB UI 操作授权未获批准，因此该次旧实例结果不能作为最终代码通过证据；最终 Bundle 的首次加载、回正、前后台重建和连续进出仍待复测。
- 2026-09-17，iOS Simulator 阻塞：当前 Cindy 会话未安装/启用 `iOS Simulator` 插件（`IOS_SIMULATOR_PLUGIN_REQUIRED`），无法执行 iOS UI 路线。

- 2026-09-16，Android ABR_LX2，Dev Client：本地 GLB、用户纹理、模型完整取景、手势松开后尺寸稳定、模型相对网格尺寸与静止态清晰度已验证；`balanced` 会话纹理实测为 742×1536，运行日志未发现新的 3D/WebGL/OOM 错误，退出后本次会话目录已删除。
- 同次 ABR_LX2 短测中，重置统计后的 4 次旋转共渲染 248 帧，Android 主 Activity 报告 jank 38 帧（15.32%）、50 分位 30ms；这只能证明功能可用，手势流畅度仍未达到最终验收标准。单次预览期间总 PSS 约 772 MiB，受 Dev Client、模型及整页资源共同影响，仍需按上方 20 次进出矩阵观察增量和是否持续增长。
- iOS Simulator、Android AVD、iOS 真机和双端压力矩阵仍待执行。
