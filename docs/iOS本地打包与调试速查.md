# iOS 本地打包与调试速查

本机（macOS 26.6 + Apple Silicon）iOS 开发调试、模拟器运行、本地打包的全流程速查。与 [Android本地打包与调试速查.md](./Android本地打包与调试速查.md) 对照阅读。

## 环境要求（本机已配置好）

| 项目 | 位置/要求 | 说明 |
| --- | --- | --- |
| Xcode | 27（`/Applications/Xcode.app`） | RN 0.81 要求 ≥16.1；iOS 27 SDK 构建需使用 UIKit Scene 生命周期 |
| CocoaPods | 1.17.0（brew 安装） | Homebrew bottle 源已换中科大镜像（`HOMEBREW_BOTTLE_DOMAIN`） |
| Node.js | v24.19.0 | 同 Android |
| Apple 签名 | **云托管证书**（Xcode 自动管理签名） | Team `PKSZAR4GAJ`，母账号已授权；不产生 .p12/.mobileprovision |
| Bundle ID | `com.jianxi.keaiji` | 微信开放平台、阿里一键登录后台均已同步 |
| 原生工程 | `ios/`（git 忽略，prebuild 生成） | 工程名 `app`，workspace 为 `ios/app.xcworkspace` |

### 关键约定：三条铁律

1. **原生目录只能用 `npm run ios:local:prebuild` 生成/刷新**。它会自动生成 iOS Scene 生命周期配置，并补回 EXCLUDED_ARCHS 架构修复（见「常用排查」第 1 条）；若 `ios/vendor/SDWebImage-5.21.7` 存在才使用该 vendor 覆盖，否则使用 Expo/CocoaPods 默认依赖。裸跑 `expo prebuild` / `npm run ios` 会洗掉 Podfile 后处理补丁。
2. **禁止 `rm -rf ios/build`**。`ios/build/generated/` 里有 RN codegen 产物（`*-generated.cpp`），删了构建报 "Build input file cannot be found"，恢复需重跑 `cd ios && pod install`（约 12s）。要清缓存只删 `ios/build/Build`。
3. **版本号禁止手改 app.json/package.json**，统一由 `scripts/bump-app-version.js` 管理（`npm run version:bump[:local]`）。

## 日常操作

### 1. 启动 Metro（开发必开，开一次挂着）

```bash
npm run start        # Metro Bundler，端口 8081
```

Debug 包不含 JS 代码，App 启动时从 Metro 拉取 bundle；改 JS/TS 保存即热更新。
打正式包（`ios:local:build` 等）时**不需要** Metro（bundle 已内嵌进包）。

### 2. 模拟器开发调试（热更新）

```bash
# 终端 1
npm run start

# 终端 2：编译 + 装进模拟器 + 启动（首次约 10~20 分钟，之后增量很快）
npx expo run:ios
```

或用 Xcode：`open ios/app.xcworkspace` → 顶部选模拟器 → **⌘R**（首次弹 "Start Metro?" 选允许可省终端 1）。

⚠️ **不要加 `--device` 参数**。Expo SDK 54 CLI 解析不了 Xcode 26.6 的 devicectl JSON，会把模拟器混进设备列表（条目名如 "iPhone 17 Pro Max (26.5)" 无个人化名称即是模拟器），选错报 error 70。

### 3. 真机调试

**前置条件（首次）：**

1. Xcode → Settings (⌘,) → Accounts：Apple ID 已登录，能看到 Team `PKSZAR4GAJ`
2. 数据线连接 iPhone → 解锁 → 「信任此电脑」
3. 手机开开发者模式：设置 → 隐私与安全性 → 开发者模式 → 打开 → 重启
4. 确认识别：`xcrun devicectl list devices` 能看到设备

**运行（Xcode 方式，推荐）：**

```bash
open ios/app.xcworkspace
```

顶部设备选真机 → **⌘R**。首次 Xcode 自动向苹果云端申请开发证书并注册设备 UDID；若报签名错，去 TARGETS app → Signing & Capabilities → 勾 **Automatically manage signing** → Team 选 `PKSZAR4GAJ`。

**运行（命令行方式）：**

```bash
npx expo run:ios        # 不带参数，检测到真机会询问用哪台
# 或绕开 Expo（设备列表异常时）：
xcodebuild -workspace ios/app.xcworkspace -scheme app -configuration Debug \
  -destination 'platform=iOS,id=<真机UDID>' build
```

真机 UDID 从 `xcrun devicectl list devices` 获取（**不是** `simctl list`，那列出的是模拟器）。

### 4. 修改代码后要不要重建？分层判断

Xcode 27 / iOS 27 SDK 要求应用使用 `UIApplicationSceneManifest` 与 SceneDelegate。项目通过 `plugins/with-ios27-scene-lifecycle.js` 在 prebuild 时生成配置并适配窗口、前后台及 URL/Universal Link 回调；不要直接手改被忽略的 `ios/` 目录。修改该插件后必须重新 prebuild 并重建 Dev Client。

| 改了什么 | 需要做什么 |
| --- | --- |
| 纯 JS/TS（`app/`、`components/`、`features/` 等） | **零命令**，Metro 热更新自动生效；App 白屏/异常时在 Metro 终端按 `r` 重载 |
| `ios/Podfile` / Pod 相关 | `cd ios && pod install` → Xcode ⌘R |
| `app.json` 原生配置（图标/权限/插件参数/InfoPlist） | `npm run ios:local:prebuild` → `cd ios && pod install` → 重跑 `npx expo run:ios`（或 Xcode ⌘R） |
| 新增/升级含原生模块的 npm 依赖 | `npm install` → 同上一行三连 |
| 版本号 | **不要手改**；开发构建无需动版本，出包脚本自动 `version:bump:local` |

### 5. 本地打包

```bash
npm run ios:local:simulator    # 模拟器包（.tar.gz，无需签名）
npm run ios:local:build        # 内测 Ad Hoc 包（.ipa，staging 环境）
npm run ios:local:prod         # 生产包（.ipa，production 环境，走 EAS 管理证书）
```

产物目录：`tmp/local-ios-builds/keaiji-<profile>.<ipa|tar.gz>`。

脚本内部流程：版本号升版（10 分钟窗口复用）→ 阿里登录原生补丁 → `expo prebuild`（自动重打两个 Podfile 补丁）→ `eas-cli build --local`。全量首次约 30 分钟+。

**Xcode Archive 出包（云托管证书路线，不走 EAS）：**

```bash
open ios/app.xcworkspace    # Product → Archive → Distribute App
```

自动管理签名下 Xcode 自动用云端 Apple Distribution 证书签名，适合 TestFlight / App Store 提交，全程无 .p12。

### 6. 打包类型区别

| 类型 | 配置 | 签名 | JS bundle | 适用场景 |
| --- | --- | --- | --- | --- |
| Debug 开发包 | Debug + `.env.development` | 模拟器免签 / 真机云托管开发证书 | 走 Metro 热更新 | 日常开发迭代 |
| preview-ipa 内测包 | Release + staging（eas.json `preview`） | EAS 管理 Ad Hoc 证书 | 内嵌 | 分发给已注册 UDID 的测试设备 |
| production 生产包 | Release + production（eas.json `production`） | EAS 管理 Distribution 证书 | 内嵌 | App Store / TestFlight |
| ios-simulator 模拟器包 | Release + staging | 无需签名 | 内嵌 | 无 Metro 完整形态验证、模拟器分发 |

debug 与 release 签名不同互不兼容，换装需先删旧 App；微信登录/支付只在 release 包可用，debug 开发走模拟（`EXPO_PUBLIC_WECHAT_AUTH/PAY_SIMULATION=1`）。

## 7. 蒲公英 iOS 内测包（Ad Hoc）发布

给测试人员发布 iOS 内测包到蒲公英，需要 Ad Hoc 签名（provisioning profile 内含已注册设备的 UDID 白名单）。两条路线：

- **有 EAS 项目权限（owner `caohuiboss`）**：`npm run ios:build:test`（云端 preview-ipa）或 `npm run ios:local:build`（本地 preview-ipa）→ 产物固定 `tmp/local-ios-builds/keaiji-preview-ipa.ipa` → `npm run pgyer:publish:ios`。**推荐**。
- **无 EAS 登录态**：走下方「本地 Xcode 云托管签名」路线（本机已趟通，2026-09-08）。

### 7.1 无 EAS 的本地 Xcode 出包（2026-09 验证）

**前置 1 —— metal-package 兼容（Xcode 26 必做一次）**

现象：GUI Distribute 报 `Couldn't locate metal-package ...`。
根因：app 内含 react-native-svg 滤镜的 `.metallib`（RNSVGFilters.bundle），ipatool 的 App Thinning 处理 `.metallib` 时仍调用 Xcode 14 起已移除的工具 `metal-package`。

修复（免 sudo，stub 放用户 PATH）：
```bash
mkdir -p ~/.codebuddy/bin
printf '#!/bin/sh\nexit 1\n' > ~/.codebuddy/bin/metal-package
chmod +x ~/.codebuddy/bin/metal-package
```
- stub 必须 `exit 1`（ipatool 将其解读为「无需切片」）；`exit 0` 会走进解析 stderr 分支反而抛第二个错。
- 使用前提：Xcode 须从带该 PATH 的**终端启动**（`open ios/app.xcworkspace`）；从 Dock/Finder 双击启动则 PATH 不含 stub，仍会报错。
- 目录写不进 Xcode.app 内的 sudo 方案（root 也 `Operation not permitted`，受保护），无需尝试。

**前置 2 —— 新测试设备加入**

1. 拿 UDID：让测试者用 iPhone Safari 打开蒲公英 UDID 助手（`https://www.pgyer.com/udid`）自取；
2. 网页添加（无需连线）：https://developer.apple.com/account/resources/devices/add
3. 添加后**重新导出 ipa 即生效**（导出时会按 Apple Developer 当前全部注册设备重建 Ad Hoc profile），**无需重新 Archive**。

**出包步骤（GUI）**：
1. `cd <项目目录> && open ios/app.xcworkspace`（必须从终端启动）
2. Product → Archive（Any iOS Device (arm64)）
3. Organizer → Distribute App → **Release Testing (Ad Hoc)**（Xcode 26 中 Ad Hoc 改名为 Release Testing，描述 "Ad hoc distribute to registered devices"）
4. **App Thinning 保持 None**
5. **Automatically manage signing** → Team `PKSZAR4GAJ` → Export → 出 `app.ipa`

**等价命令行导出（备选，绕开 GUI 选项）**：
```bash
ARCHIVE=$(ls -td ~/Library/Developer/Xcode/Archives/*/*.xcarchive | head -1)
cat > /tmp/keaiji-adhoc.plist <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>ad-hoc</string>
  <key>team</key><string>PKSZAR4GAJ</string>
</dict></plist>
EOF
xcodebuild -exportArchive -archivePath "$ARCHIVE" -exportOptionsPlist /tmp/keaiji-adhoc.plist -exportPath ~/Desktop/keaiji-ipa -allowProvisioningUpdates
```

**上传蒲公英**：`npm run pgyer:publish:ios -- --ios-file "<导出的 app.ipa 绝对路径>" --notes "iOS 测试包"`；不带 `--ios-file` 时脚本固定读取 `tmp/local-ios-builds/keaiji-preview-ipa.ipa`。

### 7.2 iOS 更新版本号的操作

版本号统一由 `scripts/bump-app-version.js` 管理，**禁止手改** app.json/package.json。机制：
- `version:bump[:local]` 只改 `app.json` / `package.json`，**不会**动 `ios/` 工程；
- GUI Archive 直接用 `ios/` 工程内的版本号，**不会**随 `app.json` 自动 bump（对比 Android：`android:local:build` 内置 bump + prebuild，无需手动）；
- 因此 iOS 出包要带上新版本，必须把版本号同步进 `ios/` 工程，即补一步 `ios:local:prebuild`。

**场景 A —— 对齐现有 `app.json` 版本（如 Android 已 bump 到 1.0.43，iOS 想同号）**：
```bash
npm run ios:local:prebuild   # 把当前 app.json 版本写进 ios/ 工程（Info.plist）
# → Xcode 重新 Archive / Distribute / Export
```

**场景 B —— 升一个全新版本**：
```bash
npm run version:bump:local    # ① app.json/package.json +1（10 分钟窗口内可复用）
npm run ios:local:prebuild    # ② 同步版本号进 ios/ 工程
# → Xcode 重新 Archive / Distribute / Export
```

验证同步是否生效：
```bash
plutil -p ios/app/Info.plist | grep CFBundleShortVersionString
```
应为最新版本号（如 `"CFBundleShortVersionString" => "1.0.43"`）。双平台同发时，若 Android 先构建 bump 而 iOS 未 prebuild，会出现「Android 新一档、iOS 旧一档」，属正常，按上面补一步即可对齐。

## 常用排查

| 现象 | 处理 |
| --- | --- |
| Xcode 模拟器列表为空 / `Unable to find a destination` error 70 | WechatOpenSDK podspec 注入的 `EXCLUDED_ARCHS[sdk=iphonesimulator*]=arm64` 误判 + Xcode 26 按架构过滤目的地。修复：`npm run ios:local:prebuild && cd ios && pod install`（脚本的 `patchPodfileExcludedArchs()` 会幂等补回 post_install 修复段） |
| `expo run:ios --device` 设备列表混入模拟器 | Expo SDK 54 CLI 与 Xcode 26.6 devicectl 不兼容，别用 `--device`；真机用 Xcode 或 `xcodebuild -destination 'platform=iOS,id=<UDID>'` |
| 构建报 `Build input file cannot be found: *-generated.cpp` | 误删了 codegen 产物。跑 `cd ios && pod install` 重新生成 |
| `pod install` 下载超时（CDN/jsdelivr/maven/github） | 国内网络抖动，原样重跑即可（增量缓存）；反复失败挂代理 `export https_proxy=...`，git clone 可用 `GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0='url.https://ghfast.top/https://github.com/.insteadOf' GIT_CONFIG_VALUE_0='https://github.com/' pod install` |
| `pod install` 报 SSL `certificate verify failed` | Homebrew `ca-certificates` 的 post-install 失败导致根证书缺失，跑 `brew postinstall ca-certificates` 后重试 |
| 真机报 `requires a development team` | Xcode → TARGETS app → Signing & Capabilities → 勾自动管理签名 → 选 Team `PKSZAR4GAJ` |
| 真机没出现在设备列表 | `xcrun devicectl list devices` 确认；重插线、点信任、确认开发者模式已开并重启过手机 |
| 构建输出被管道截断看不到错误 | 不要 `xcodebuild ... \| grep \| head`（SIGPIPE 还会杀构建）；用 `> /tmp/build.log 2>&1` 重定向后 grep 文件 |
| 首次全量编译 10~20 分钟 | 正常（116 个 pods）；期间勿睡眠（`caffeinate -i`），勿并行第二个 xcodebuild（DerivedData 锁冲突） |
| 装包报 `Failed to find matching arch` | 产物缺 arm64 切片（多为历史遗留，架构修复后不应出现）；确认修复在位后重编 |
| GUI Distribute 报 `Couldn't locate metal-package` | Xcode 26 ipatool 残留调用已移除的工具（app 含 react-native-svg `.metallib` 才触发）。处理：App Thinning 保持 None；和/或装 `~/.codebuddy/bin/metal-package` stub（`exit 1`）+ 从终端 `open ios/app.xcworkspace` 启动。详见 §7.1 |

## 与裸 Expo/EAS 通用流程的差异（同事命令表对照）

网上/同事的裸 Expo 项目通用命令在本项目**不能直接照搬**，差异与替换关系如下：

| 通用命令（裸 Expo 可用） | 本项目替换命令 | 差异原因 |
| --- | --- | --- |
| `npx expo prebuild --clean` | `npm run ios:local:prebuild` | 裸 prebuild 会洗掉 Podfile 两个补丁（SDWebImage vendor + EXCLUDED_ARCHS 修复）→ 模拟器列表消失；封装脚本自动补回。`--clean` 全量重建也没必要（脚本默认保留） |
| `eas build -p ios --profile production --local` | `npm run ios:local:prod` | 封装 = 版本号自动管理（禁手改）+ 原生补丁守护 + prebuild + eas 本地构建 |
| `eas submit -p ios --profile production` | `npm run ios:submit:prod` | 同命令别名 |
| `eas build -p android --profile production --local` | `npm run android:local:build` | 同 iOS 逻辑的 Android 封装 |
| `npx expo run:ios --device` | Xcode 选真机 ⌘R，或 `xcodebuild -destination 'platform=iOS,id=<UDID>'` | 本机 Expo SDK 54 CLI + Xcode 26.6 的 devicectl 解析 bug 会把模拟器混进设备列表（error 70）；其他机器/版本组合可能无此问题 |
| `npx expo run:android --device` | `npm run android -- --device <model>` | expo 按 model 名匹配设备（`adb devices -l` 的 model 字段），不认序列号 |
| `npx expo start -c` | 等价 `npm run start -- --clear` | 通用，清 Metro 缓存解决模块解析错误，本项目同样适用 |

**判断原则**：凡会触发 `expo prebuild` 或改写 `ios/`/`android/` 原生目录的命令，一律走项目封装（`ios:local:*` / `android:local:*`）；纯 Metro/日志类命令通用。

## 缓存目录说明

| 目录 | 作用 | 可否删除 |
| --- | --- | --- |
| `ios/build` | Xcode 构建产物 + **RN codegen 产物** | **禁止整删**（见铁律 2）；只可删 `ios/build/Build` |
| `ios/Pods` | CocoaPods 依赖 | 可删，`pod install` 重建（需网络） |
| `ios/vendor/SDWebImage-5.21.7` | 锁版本的 SDWebImage 源码（被 gitignore，丢失会导致构建脚本报错） | 从 GitHub 下载 5.21.7 tag 源码恢复 |
| `tmp/local-ios-builds` | 本地打包产物（.ipa/.tar.gz） | 按需清理 |
| `~/Library/Caches/CocoaPods` | podspec/下载缓存 | 可删，代价是重新下载 |
