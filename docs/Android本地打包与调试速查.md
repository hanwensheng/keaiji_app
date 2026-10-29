# Android 本地打包与调试速查

本机（macOS + Apple Silicon）Android 本地构建、模拟器调试、发布的全流程速查。发布细节见 [蒲公英自动发布.md](./蒲公英自动发布.md)。

## 环境要求（本机已配置好）

| 项目          | 位置/要求                           | 说明                                                                                                      |
| ------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Node.js       | nvm v24.19.0                        | `~/.nvm/versions/node/v24.19.0/bin`                                                                       |
| JDK           | **JDK 17 必需**                     | `/Library/Java/JavaVirtualMachines/microsoft-17.jdk`，Gradle 8.14.3 不支持 Java 25（Android Studio JBR）  |
| Android SDK   | `~/Library/Android/sdk`             | build-tools 36.0.0、platform-tools、NDK 27（Gradle 自动补齐）；`~/.zshrc` 已固定 ANDROID_HOME 与 adb 路径 |
| 签名 keystore | `keystore/keaiji.keystore`          | 证书 MD5 固定 `348be95fd171ecf545b29b52c241827f`                                                          |
| 签名/发布配置 | `.env.production.local`（git 忽略） | 签名密码 + JAVA_HOME + PGYER_API_KEY                                                                      |
| 模拟器        | Android Studio 创建 Pixel 9 AVD     | 镜像为 ARM 64 v8a，API 37.1                                                                               |

### 关键约定：JDK 17

- 构建脚本 `local-build-android.js` 尊重已存在的 `JAVA_HOME`，但 IDE 终端会注入 Android Studio 的 JBR 25，导致 Gradle 报 `Unsupported class file major version 69`。
- 解决：`.env.production.local` 中固定 `JAVA_HOME=/Library/Java/JavaVirtualMachines/microsoft-17.jdk/Contents/Home`（env 文件覆盖优先级高于注入）。
- 终端已固定：`~/.zshrc` 中已 export JAVA_HOME 指向 JDK 17，新开终端自动生效。
- Android Studio 打开 `android/` 工程时，同样需在 Gradle settings 里把 Gradle JDK 选为 17。
- 终端已固定 `ANDROID_HOME`（`~/.zshrc`），adb/emulator 命令可直接使用，无需全路径。
- 阿里镜像已全局生效：`~/.gradle/init.d/aliyun-mirrors.init.gradle`（expo run:android 与 Android Studio 均自动加载）。

## 日常操作

### 1. 启动模拟器

```bash
~/Library/Android/sdk/emulator/emulator -avd Pixel_9 &
# 或 Android Studio → Device Manager → Pixel 9 → ▶
```

### 2. 开发调试（热更新）

```bash
npm run android            # 构建 dev client 装到模拟器，改代码热更新
npm run dev:hot            # Expo Go 模式（无原生功能），快速看 UI
npm run android:logs:live  # 实时 logcat（只看刻爱记相关）
```

### 3. 打 release 测试包

```bash
npm run android:local:build    # 版本号自动 +1（10 分钟窗口内复用），构建 APK 并校验签名
```

产物：

- 时间戳副本：`tmp/local-builds/keaiji-local-release-<时间戳>.apk`
- Gradle 原始产物：`android/app/build/outputs/apk/release/app-release.apk`

### 4. 安装到模拟器/真机

```bash
npm run android:local:install   # 构建 + 安装 + 自动启动
# 或手动安装已有包
~/Library/Android/sdk/platform-tools/adb install -r tmp/local-builds/<最新apk>
# 启动
~/Library/Android/sdk/platform-tools/adb shell monkey -p com.jianxi.keaiji -c android.intent.category.LAUNCHER 1
```

真机需先开启 USB 调试并授权；覆盖安装要求版本号递增（脚本自动处理）。

### 5. 发布蒲公英

```bash
npm run pgyer:publish:android                        # 自动上传 tmp/local-builds 最新 APK
npm run pgyer:publish:android -- --notes "更新说明"   # 自定义更新说明
```

### 6. 真机 dev client 开发（原生功能调试）

```bash
npm run android -- --device <设备型号名>   # 首次构建安装 dev client（约 8 分钟，之后无需重装）
adb reverse tcp:8081 tcp:8081              # USB 端口转发（拔线后失效，重插需重跑）
npx expo start --dev-client                # 启动 Metro，手机打开 App 自动连接
```

- 设备型号名：`adb devices -l` 输出中的 `model:` 字段（如 PJA110）；expo 按 model 名匹配设备，**不认序列号**。
- 未提交 git 改动时需 `EXPO_NO_GIT_STATUS=1` 环境变量跳过 prebuild 询问。
- 已装过 dev client 后日常只需：`adb reverse` + `npx expo start --dev-client` + 手机打开 App。
- 手机摇一摇打开 Dev Menu（Reload / Element Inspector / Perf Monitor）；Metro 按 `j` 打开 React Native DevTools。

### 7. debug 与 release 签名差异

| 项            | debug（dev client / 模拟器）                                                                                                     | release（蒲公英包）        |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| 签名文件      | `~/.android/debug.keystore`（自动生成）                                                                                          | `keystore/keaiji.keystore` |
| 覆盖安装      | 两者互不兼容，换装需先卸载旧包                                                                                                   | 同左                       |
| 微信登录/支付 | **不可用**（签名与微信开放平台不匹配），走模拟（`EXPO_PUBLIC_WECHAT_AUTH_SIMULATION=1` / `EXPO_PUBLIC_WECHAT_PAY_SIMULATION=1`） | 可用，真实拉起微信         |
| 用途          | 日常开发、热更新                                                                                                                 | 内测分发、上架             |

真实微信登录/支付只能在 release 包上验证；debug 下用模拟账号走通流程。

## 常用排查

| 现象                                                    | 处理                                                                        |
| ------------------------------------------------------- | --------------------------------------------------------------------------- |
| Gradle 报 `major version 69`                            | JAVA_HOME 被 JBR 25 覆盖，检查 `.env.production.local` 的 JAVA_HOME         |
| `expo run:android` 报 `SDK location not found`          | 设置 `ANDROID_HOME=~/Library/Android/sdk`（zshrc 已固定，重开终端生效）     |
| `expo run:android` 报 `Could not find device with name` | 设备名用 `adb devices -l` 的 model 字段，不是序列号                         |
| 安装报 `INSTALL_FAILED_UPDATE_INCOMPATIBLE`             | 签名不同，先卸载旧包再装（debug/release 互不兼容）                          |
| prebuild 卡在 `Continue with uncommitted changes?`      | 构建前加 `EXPO_NO_GIT_STATUS=1` 环境变量                                    |
| APK 签名 MD5 不匹配                                     | 用新 keystore 时以 `APK_CERT_MD5` 环境变量覆盖期望值                        |
| 首次构建慢（14 分钟+）                                  | 正常：下载 Gradle 8.14.3 + 依赖到 `tmp/gradle-home`（约 4.3GB，可删后重下） |

## 缓存目录说明

| 目录                                  | 作用                                               | 可否删除                        |
| ------------------------------------- | -------------------------------------------------- | ------------------------------- |
| `tmp/gradle-home`                     | Gradle 用户主目录（依赖缓存 4.1GB + 发行版 146MB） | 可删，代价是下次构建重新下载    |
| `tmp/gradle-temp`                     | 构建临时文件                                       | 随时可删                        |
| `tmp/local-builds`                    | APK 输出                                           | 按需清理                        |
| `tmp/local-build-version-window.json` | 10 分钟内版本号复用记录                            | 随时可删，删后下次构建版本号 +1 |
