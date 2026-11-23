# iOS EAS 打包流程

本文记录刻爱记 iOS 云打包流程，适用于 Windows 本机通过 EAS 云端构建 IPA、TestFlight 和 App Store 包。

## 当前项目配置

- Expo 项目：`@caohuiboss/keaiji`
- iOS Bundle ID：`com.jianxi.keaiji`
- Apple Team：`PKSZAR4GAJ`，`Henan Jianxi Information Technology Consultancy Services Co., Ltd. (Company/Organization)`
- 内测构建 profile：`preview-ipa`
- 带接口日志的内测构建 profile：`preview-ipa-debug`
- 生产构建 profile：`production`

注意：当前已确认拥有 `com.jianxi.keaiji` 所属 Apple Developer 账号权限，iOS Bundle ID 已改回 `com.jianxi.keaiji`。微信开放平台、阿里一键登录等第三方后台也要同步使用这个 iOS Bundle ID。

## 首次配置凭证

登录 EAS：

```bash
npx eas-cli@27.9.0 login
```

配置 iOS 构建凭证：

```bash
npm run ios:credentials
```

交互选项按下面选择：

```text
Which build profile do you want to configure? -> preview-ipa
What do you want to do? -> Build Credentials
What do you want to do? -> All: Set up all the required credentials to build your project
Generate a new Apple Distribution Certificate? -> yes
Register devices now? -> yes
How would you like to register your devices? -> Input
```

输入测试设备 UDID 后，EAS 会创建 Apple Distribution Certificate 和 Ad Hoc Provisioning Profile。完成后看到 `All credentials are ready to build` 即可退出。

后续新增测试设备时执行：

```bash
npm run ios:devices
```

新增设备后必须先同步项目正在使用的 Ad Hoc provisioning profile，再重新打包，因为 iOS Ad Hoc 包只支持构建时写入 provisioning profile 的设备。

如果 `ios:local:build` 仍显示旧设备列表，执行：

```bash
npm run ios:credentials
```

然后进入 `Build Credentials -> All: Set up all the required credentials to build your project`，勾选新的 iPhone 设备后保存。

## 打 iOS 测试包

构建使用当前配置的展示版本，不会自动升版；需要升版时先运行 `npm run version:bump`。EAS 的构建编号仍按 profile 自动递增。

普通内测包：

```bash
npm run ios:build:test
```

如果需要排查接口问题，打带 API 日志的调试内测包：

```bash
npm run ios:build:test:debug
```

构建完成后，EAS 会输出安装链接。用已注册 UDID 的 iPhone 打开链接安装。

查看最近 iOS 构建：

```bash
npm run ios:build:list
```

## 生产包和 TestFlight

生产包用于 App Store Connect、TestFlight 和正式上架。生产包不需要 UDID。

只构建生产包：

```bash
npm run ios:build:prod
```

构建完成后提交到 App Store Connect：

```bash
npm run ios:submit:prod
```

一键构建并自动提交：

```bash
npm run ios:release:prod
```

首次提交前，需要在 App Store Connect 创建 App 记录，并确认 Bundle ID 为 `com.jianxi.keaiji`。

## 发布前检查

发布生产包前确认：

- App Store Connect 已创建 App 记录。
- Apple Developer 里的 App ID 已启用 Associated Domains。
- 微信开放平台的 iOS Bundle ID 已配置为 `com.jianxi.keaiji`。
- 阿里一键登录的 iOS 授权码已按 `com.jianxi.keaiji` 生成，并同步到 `eas.json`。
- 后端接口建议使用 HTTPS 域名，不建议生产包继续使用 HTTP 裸 IP。
- 接口域名使用 `https://api.zhonghantong.vip/api`，请求路径会包含 `/api` 前缀。
- 如果接口域名变化，更新 `eas.json` 中 `preview` 和 `production` 的 `EXPO_PUBLIC_API_BASE_URL`、`EXPO_PUBLIC_WS_BASE_URL` 后重新打包。

## 今天的接口排障结论

已拆包确认当前 IPA 内部确实写入：

```text
EXPO_PUBLIC_API_BASE_URL=https://api.zhonghantong.vip/api
EXPO_PUBLIC_WS_BASE_URL=wss://api.zhonghantong.vip/ws
NSAllowsArbitraryLoads=true
Bundle ID=com.jianxi.keaiji
```

因此该 IPA 不是 profile 选错、云打包没生效或 Bundle ID 没更新。当前已改为 HTTPS API 域名：

```text
https://api.zhonghantong.vip/api
wss://api.zhonghantong.vip/ws
```

## WeChat SDK 云构建依赖

当前项目已移除本地 `expo-wechat` iOS 补丁方案，恢复为默认云构建路径。也就是说，EAS 会按 `expo-wechat` 上游 podspec 解析微信 iOS SDK。

`expo-wechat` 默认会依赖 CocoaPods 的 `WechatOpenSDK-XCFramework ~> 2.0.5`，该 pod 在 `pod install` 时会从腾讯下载源拉取：

```text
https://dldir1.qq.com/WechatWebDev/opensdk/XCFramework/OpenSDK2.0.5.zip
```

如果 EAS 云构建在 `pod install` 阶段出现网络类错误，例如 `curl: (35) Recv failure: Connection reset by peer`，通常是第三方下载源在云端网络下断连，不是项目本身的 Xcode 编译配置错误。
