# `keaiji_app_v2` 项目说明与开发计划

> **使用方式**：创建 `keaiji_app_v2` 后，把本文复制到新项目根目录并命名为 `PROJECT_BRIEF.md`。任何开发者或 AI 改代码前先阅读本文、项目 `AGENTS.md` 和目标功能目录。  
> **第一期**：3 个月（12 周）核心创作链路内测版；不替换当前正式 App。

## 1. 项目目标

`keaiji_app_v2` 是刻爱记 App 的 V2 重构工程。产品能力保持不变：用户选择手机型号、效果和材质，完成单层或双层手机壳 DIY，查看 3D 效果并生成设计导出图；后续再对接工厂刀图和下单。

第一期不增加功能、不改 UI，完整重构两个核心能力：

1. **3D 手机壳预览**：统一 Three.js/WebView 生命周期、模型加载、纹理和 GLB 模型合同，降低跨端加载失败、贴图异常和偶发闪退风险。
2. **DIY 编辑器**：分离草稿、图层编辑、平台渲染、导出和持久化，防止一个元素的显示、选中、翻转、导出被多个页面/组件共同决定。

## 2. 为什么新建 V2

旧工程 `keaiji_app` 的主要功能基本实现，但关键模块的结构性问题已影响维护：

| 领域 | 旧工程问题                                                                                   | V2 目标                                                                                      |
| ---- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 3D   | 两个大量重复的 WebView Viewer 分别管理 HTML、WebGL、GLB、消息、重试和生命周期                | 一个 `CaseViewerController`、一份 Runtime、一套消息协议，使用 `SceneMode` 区分效果与设计预览 |
| GLB  | 运行时才发现网格、UV、法线或层结构不符合贴图要求                                             | 模型入库前审计 `background` / `foreground` 网格、UV、法线、覆盖和默认朝向                    |
| DIY  | 渲染、命中、翻转、导出、草稿持久化散落在页面、Hook、画布、缓存中；Android/iOS 分歧进入业务层 | 共享 document、命令、仓储、导出快照；平台差异只能留在 renderer 适配层                        |

目标不是代码美化，而是让后续新增机型、改 DIY、接刀图时，所有改动有明确所有者和双端验证。

## 3. V2 与旧工程的关系

```text
keaiji_app_v2/                    V2 唯一可运行、可发布代码
  src/                            新实现
  reference/keaiji_app/           旧工程只读参考：核对 UI、接口、资源、业务规则
```

- `reference/keaiji_app` 不属于 V2 运行时代码：不加入 Metro、TypeScript、ESLint 的源码扫描路径，禁止从其中 import。
- 旧工程只可用于理解行为和提取验收用例；不能整段复制旧 3D Viewer、DIY 工作区或草稿仓储。
- 可复用资源、接口字段和业务规则必须在 V2 对应模块重新定义类型、来源与验证。
- 旧正式 App 保持可用；V2 草稿、缓存和测试数据使用独立 namespace，第一期不自动迁移旧草稿。

## 4. 技术与目录规则

- 以已验证可正常运行、安装的个人模板创建 V2。
- 第一期开局保持 **Expo SDK 54 / React Native 0.81**；不因模板使用而升级 Expo、RN、Three.js 或 WebView。
- 采用模板的 `app / pages / features / services / providers` 职责；第一期不把 React Query/Zustand 与旧 repository/listener 并行用于同一业务事实。

```text
src/
  app/                         路由壳与根布局，保持薄
  pages/
    login/                     登录 UI、logic、api、type
    catalog/                   选机、效果、材质
    diy/                       编辑页面编排
    design-preview/            设计 3D 预览
    design-complete/           内测完成页，不创建订单
  features/
    auth/                      会话、token、登录返回
    product-selection/         ProductSelection、目录映射、选择失效
    case-viewer/               Viewer Controller、Runtime、模型合同
    diy-document/              schema、命令、undo/redo、草稿仓储
    diy-renderer/              iOS/Android 画布、命中、手势适配
    diy-export/                preview、printImg1、printImg2
  services/                    API、日志、错误监控、环境配置
  components/                  已证明跨页面复用的 UI
```

依赖方向：`app -> pages -> features/components -> services/utils/native`。领域模块不能依赖页面或路由。

## 5. 第一期范围

### 必须交付

```text
最小启动/隐私
  -> 短信登录 / V2 会话恢复 / 登录失效回跳
  -> 选择机型、效果、材质
  -> 单层/双层 DIY
  -> 3D 效果舞台与设计预览
  -> 保存、退出、重新进入
  -> preview / printImg1 / printImg2 导出
  -> 内测设计完成页
```

开放：图片导入、选中、移动、缩放、旋转、横/竖翻转、透明度、图层排序、删除、撤销/重做、单层/双层切换。背景与前景总图层最多 24 个。

固定双端验收样本：无磁环单层、无磁环双层、带磁环双层各 1 个。

### 明确后置

- 工厂刀图合成和厂商生产文件验收。
- 真实订单、上传、地址、微信支付和售后。
- 微信登录、阿里一键登录。
- 我的设计、热门作品、账户中心等非核心页面。
- 历史草稿迁移、SDK 升级、全量状态管理迁移、全量 GLB 重制。

## 6. 关键业务规则

1. 未选效果不能进入材质；产品选择或编辑变更必须使过期 preview/print 失效。
2. 编辑完成只保存和导出设计，不创建订单、不支付。
3. 单层必须导出 `printImg1`；双层必须导出 `printImg1` 和 `printImg2`。
4. 图层数组自底向顶是唯一排序事实，不保存冲突的 `zIndex`。
5. `DiyDocument -> ExportSnapshot` 是唯一导出输入，导出不能读取页面过期闭包。
6. 路由仅传 ID 等轻量参数；图片、GLB、完整草稿不进路由；预览 session 只存在内存。
7. `background` / `foreground` 是 DIY 双层 GLB 唯一贴图目标；不合格模型禁止进入 V2，不在运行时猜测修复。
8. 同时只允许一个活跃 WebView/WebGL Viewer；退出预览前先卸载 Viewer。

## 7. 目标架构

### 3D

```text
页面（效果 / 设计预览）
  -> CaseViewerController
       -> ViewerInput + ViewerState + SceneMode
       -> 唯一 WebView 生命周期、错误、重试、AppState/focus
       -> 单一 Three.js Runtime bundle
       -> GLB Model Contract 审计
```

页面不能自行拼 HTML、管理 WebView 重挂载、加载 GLB 或转换贴图 base64。

### DIY

```text
页面 UI
  -> DiyDocument / DiyCommand
       -> DiyRepository（草稿与素材）
       -> DiyCanvasRenderer（iOS / Android 适配）
       -> DiyExport（只读取 ExportSnapshot）
       -> ViewerInput
```

iOS 和 Android 可使用不同原生绘制节点，但必须共享 document、命令、图层顺序、变换语义、导出规则和测试用例。Android 的 SVG、命中层、翻转缓存和图片 ready 特殊处理只允许在 `diy-renderer` 中出现。

## 8. 12 周计划与闸门

| 周次 | 重点                                                  | 可见交付物                        | 闸门   |
| ---- | ----------------------------------------------------- | --------------------------------- | ------ |
| 1    | 创建 V2、模板适配 Expo 54、双端启动、复制旧工程为参考 | Dev Client 双端启动，参考目录隔离 | G0     |
| 2    | 短信登录、会话恢复、API、产品数据                     | 登录与 V2 会话可用                |        |
| 3    | 选机、效果、材质、空编辑器                            | 登录→选品→编辑入口打通            | **G1** |
| 4    | Viewer Controller/Runtime/模型合同 POC                | 单模型加载、失败重试、前后台恢复  |        |
| 5    | 效果舞台和设计预览接入新 Viewer                       | 双端加载/切换/贴图/返回通过       | **G2** |
| 6    | DiyDocument、命令、草稿仓储、导出快照                 | 草稿逻辑独立可测                  |        |
| 7    | 单层画布、图片导入、手势                              | 单层编辑保存重开可用              |        |
| 8    | 双层、磁环、翻转、排序、undo/redo                     | 三种固定样本可编辑                |        |
| 9    | 导出和 3D 联动                                        | 单/双层导出和预览恢复通过         | **G3** |
| 10   | 整合、异常路径、双端稳定性                            | 完整主链路跑通                    |        |
| 11   | 回归、候选包、产品验收                                | 无 P0/P1 的候选包                 | **G4** |
| 12   | 内测发布、问题收口、第二期输入                        | 内测包、验收报告、已知限制        | 交付   |

闸门未通过时，不扩范围：G1 不通过不开始 3D/DIY 大规模开发；G2 不通过先修 Viewer；G3 不通过第 10 周只修 DIY；G4 不通过第 12 周只修 P0/P1。

3 个月是紧凑排期。刀图、支付、历史迁移或 SDK 升级如提前加入，必须重新评估时间。

## 9. 验收与 AI 协作

每周执行 `npm run lint`、`npx tsc --noEmit`，记录 iOS/Android 设备、OS、WebView 版本、样本与结果。内测前必须验证登录、选品返回、单/双层编辑、保存重开、3D 首载/连续进出 10 次/前后台/失败重试、单层 `preview + printImg1` 与双层 `preview + printImg1 + printImg2`。设计完成页不可触发订单、支付、上传或刀图合成。

AI 可以阅读旧工程、梳理调用链、创建新目录、迁移 UI、提取类型、编写纯逻辑、整理测试和审查 diff；AI 不能替代真机安装与触摸验证、3D GPU/WebView 稳定性判断、导出图验收、产品视觉确认和正式接口安全验证。

开发方式：每天小步可运行、双端验证、更新问题台账；不能累积一周代码后才首次上真机。

## 10. 第二期方向

内测通过后按顺序推进：刀图合成与厂商样本 → 订单/上传/地址/支付 → 原生登录 → 历史草稿和非核心页面 → 正式灰度替换。SDK 升级和全量状态管理调整单独立项。
