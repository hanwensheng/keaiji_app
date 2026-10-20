# Android RN / SVG 透明导出对照

2026-10-20，Android 2509FPN0BC（7f4e5881），现有 Dev Client + Metro。每张左侧 RN、右侧 SVG；原始输出均为 440×920 PNG。使用独立合成样本，不读取用户图片或草稿。

- [图片](./images.png)：X/Y/XY 翻转、旋转、contain/cover、矩形描边。
- [抠图](./cutout.png)：有孔洞的 Alpha 与描边。
- [文字](./text.png)：中英多行、旋转及翻转；文字基线可见差异，不能切换正式默认。
- [双层出血](./dual-bleed.png)：双层叠加、独立比例与内容偏移。

复现工具为 components/diy-canvas/test-utils/device-export-audit.tsx，仅供开发。临时添加 Expo 路由导出该组件，进入后自动依次生成 8 张 PNG，输出到 Expo FileSystem cache/diy-canvas-audit；收集后删除临时路由。工具不写草稿、不调用订单。正式路由中不保留此入口。

此样本只提供 Android 合成图像证据；高清真实照片、单/双层四组合、保存重开、iOS 与耗时/峰值内存均未因此通过。默认透明导出仍为 RN。
