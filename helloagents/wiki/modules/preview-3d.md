# 模块：预览与 3D 渲染

## 入口文件

- `components/phone-case/phone-case-model-viewer.tsx`
- `components/phone-case/phone-case-design-preview.tsx`
- `components/screens/craft/design-preview-screen.tsx`
- `components/screens/craft/effect-model-preview-screen.tsx`
- `features/diy-editor/preview-session.ts`

## 渲染架构

- React Native 侧使用 `WebView` 加载 HTML。
- HTML 注入本地 `assets/phone-case-viewer/phone-case-viewer.bundle`。
- Three.js 负责加载 GLB/OBJ/FBX/STL 等模型和贴图。
- WebView 通过 `postMessage` 回传状态：
  - texture start/loaded/error
  - atlas 生成
  - model loading/loaded/failed

## 当前 3D 视觉状态

- 保持当前 WebView + Three.js 渲染方式。
- 灯光包含 HemisphereLight、keyLight、fillLight。
- 渲染器：
  - clearColor 白色。
  - outputColorSpace 为 sRGB。
  - toneMapping 为 ACESFilmicToneMapping。
- 设计贴图使用 MeshBasicMaterial，避免受光照影响变暗。
- 手机壳侧面有 glow overlay，当前目标是避免黑边和“一片白”。

## 贴图合成

- `baseTextureUri`：机型背图或底图。
- `caseMaterialTextureUri`：材质图。
- `backgroundTextureUri`：双层背景图。
- `foregroundTextureUri`：单层最终图或双层前景图。
- `backgroundLayerOpacity`：双层背景透明度。
- GLB 的可编辑 UV 区域与编辑器画布水平相反，atlas 绘制时会翻转内容区。

## 加载态

- 预览页等待模型/纹理期间必须显示加载动画或文字，不允许纯白屏空等。
- 效果预览页初次进入或切换图片时也必须显示 loading。
- 当前可接受做法是保留延迟挂载，但期间展示 ActivityIndicator。

## 预览行为

- 订单确认页点击手机壳缩略图不应打开预览页面。
- 工艺页和编辑器中的主动预览才进入 `/design-preview`。

