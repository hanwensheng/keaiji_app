# 编辑器图片预览与导出就绪调整

## 图片加载与清晰度

iOS 图片节点等待自身 onLoad，不再使用 Image.getSize 的尺寸查询结果提前判定已绘制；Android 保留尺寸查询作为缓存命中时缺少加载回调的补偿。节点身份及卸载后的回调防护沿用现有门禁。

> 后续变更：iOS 与 Android 画布预览均使用最长边 1536 的受控图片，草稿原图和高清导出继续使用原图。下文为当时的实现记录。

iOS 编辑预览直接使用草稿原图，SVG 图像使用长边 2048 的固定局部坐标系，通过外层变换映射显示尺寸，避免缩放和松手改变图片节点尺寸及身份。该行为仅作用于 iOS 编辑预览；Android 及原图导出沿用原有几何。Android 受控预览长边由 1024 调整为 2048，大图继续生成 PNG 变体；原图及高清导出不使用派生 URI。

## 导出版本与构建配置

印刷导出版本从 print-v6-ring 升为 print-v7-node-load，预览版本从 preview-v4-ring 升为 preview-v5-node-load。旧版本导出需按既有流程重新生成；下单、支付和印刷图上传协议未调整。

工作区已有配置将应用版本由 1.0.47 更新为 1.0.52，EAS projectId 从 5ccedad0-cbdb-4d9f-9f4c-d612432af758 改为 bf4a3bbe-be4a-4cf9-8e0f-8d64121bfc8a，owner 改为 coderabbit，并将 preview-ipa 的 iOS 凭据来源设为 local。项目归属变化影响后续 EAS 构建与更新归属；本次未执行构建、发布或验证远端权限。版本号三处保持一致，本次提交整理未手动调整版本。

## 验证与限制

- npm run lint：通过，0 错误、19 个既有警告。
- npx tsc --noEmit：通过。
- node --test components/diy-canvas/canvas-preview-element.test.mjs components/diy-canvas/canvas-ready-image.test.mjs components/diy-canvas/canvas-svg.test.mjs features/order/draft-preview.test.mjs：31 项通过。
- git diff HEAD --check：通过。

当前工具列表没有模拟器技能要求的 mcp__node_repl__js / computer-use:computer-use，未完成 iOS/Android 模拟器游客及短信登录路线、图片缩放视觉、双层截图和导出后的设备验收，也未提供新截图。自动化测试不能证明原生解码时序及视觉效果；需要具备交互工具的环境补测。未构建或发布安装包。

本地 keystore/ 含签名材料，按仓库安全约定不纳入提交。
