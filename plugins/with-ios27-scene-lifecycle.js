const { withAppDelegate, withInfoPlist, withPodfile } = require('@expo/config-plugins');

const SCENE_DELEGATE = [
  '',
  '/// iOS 27 SDK 要求的 UIKit Scene 生命周期适配。',
  '@available(iOSApplicationExtension, unavailable)',
  '@objc(AppSceneDelegate)',
  'open class AppSceneDelegate: UIResponder, UIWindowSceneDelegate {',
  '  open var window: UIWindow?',
  '',
  '  private func appDelegate() -> AppDelegate? {',
  '    UIApplication.shared.delegate as? AppDelegate',
  '  }',
  '',
  '  open func scene(',
  '    _ scene: UIScene,',
  '    willConnectTo session: UISceneSession,',
  '    options connectionOptions: UIScene.ConnectionOptions',
  '  ) {',
  '    guard let windowScene = scene as? UIWindowScene, let delegate = appDelegate() else { return }',
  '    if let existingWindow = delegate.window {',
  '      existingWindow.windowScene = windowScene',
  '      window = existingWindow',
  '      existingWindow.makeKeyAndVisible()',
  '    } else if let factory = delegate.reactNativeFactory {',
  '      let newWindow = UIWindow(windowScene: windowScene)',
  '      window = newWindow',
  '      delegate.window = newWindow',
  '      factory.startReactNative(withModuleName: "main", in: newWindow, launchOptions: nil)',
  '      newWindow.makeKeyAndVisible()',
  '    }',
  '',
  '    connectionOptions.urlContexts.forEach { context in',
  '      _ = delegate.application(UIApplication.shared, open: context.url, options: [:])',
  '    }',
  '    connectionOptions.userActivities.forEach { activity in',
  '      _ = delegate.application(UIApplication.shared, continue: activity, restorationHandler: { _ in })',
  '    }',
  '  }',
  '',
  '  open func sceneDidDisconnect(_ scene: UIScene) { window = nil }',
  '  open func sceneDidBecomeActive(_ scene: UIScene) { appDelegate()?.applicationDidBecomeActive(UIApplication.shared) }',
  '  open func sceneWillResignActive(_ scene: UIScene) { appDelegate()?.applicationWillResignActive(UIApplication.shared) }',
  '  open func sceneWillEnterForeground(_ scene: UIScene) { appDelegate()?.applicationWillEnterForeground(UIApplication.shared) }',
  '  open func sceneDidEnterBackground(_ scene: UIScene) { appDelegate()?.applicationDidEnterBackground(UIApplication.shared) }',
  '',
  '  open func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {',
  '    contexts.forEach { context in',
  '      _ = appDelegate()?.application(UIApplication.shared, open: context.url, options: [:])',
  '    }',
  '  }',
  '',
  '  open func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {',
  '    _ = appDelegate()?.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })',
  '  }',
  '}',
].join('\n');

// 新增：给Podfile追加post_install，强制所有pod deployment target =15.1
// 修复Podfile，post_install 强制所有pod deploymentTarget=15.1
function withPodDeploymentTargetFix(config) {
  return withPodfile(config, (config) => {
    let podfileContent = config.modResults.contents;
    const marker = 'FIX_POD_DEPLOYMENT_TARGET_151';
    // 如果已经标记，直接跳过
    if (podfileContent.includes(marker)) return config;

    // 我们要插入的ruby代码块
    const patchCode = `
  # ${marker}: Force ALL native targets including PrivacyInfo
  installer.pods_project.native_targets.each do |target|
    target.build_configurations.each do |cfg|
      cfg.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '15.1'
    end
  end
`;

    // 判断是否已经存在post_install
    if (podfileContent.includes('post_install do |installer|')) {
      // 找到post_install的end之前插入代码
      podfileContent = podfileContent.replace(/post_install do \|installer\|([\s\S]*?)end/, (match, body) => {
        return `post_install do |installer|${body}\n${patchCode}\nend`;
      });
    } else {
      // 没有post_install，则新建完整块
      podfileContent += `
post_install do |installer|
${patchCode}
end
`;
    }

    config.modResults.contents = podfileContent;
    return config;
  });
}


// function withSceneManifest(config) {
//   return withInfoPlist(config, (config) => {
//     config.modResults.UIApplicationSceneManifest = {
//       UIApplicationSupportsMultipleScenes: false,
//       UISceneConfigurations: {
//         UIWindowSceneSessionRoleApplication: [
//           {
//             UISceneConfigurationName: 'Default Configuration',
//             UISceneDelegateClassName: 'AppSceneDelegate',
//           },
//         ],
//       },
//     };
//     return config;
//   });
// }

function withSceneManifest(config) {
  return withInfoPlist(config, (config) => {
    // ✅ 安全写法：存在就复用，不存在新建，只追加UIApplicationSceneManifest
    config.modResults.UIApplicationSceneManifest = {
      ...(config.modResults.UIApplicationSceneManifest || {}),
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: 'Default Configuration',
            UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).AppSceneDelegate',
          },
        ],
      },
    };
    return config;
  });
}


function withSceneAppDelegate(config) {
  return withAppDelegate(config, (config) => {
    if (config.modResults.language !== 'swift') {
      throw new Error('iOS 27 Scene lifecycle plugin currently requires a Swift AppDelegate.');
    }
    let contents = config.modResults.contents;
    if (!contents.includes('open class AppSceneDelegate: UIResponder, UIWindowSceneDelegate')) {
      const startMarker = '    factory.startReactNative(';
      const windowSetup = [
        '    // 先创建窗口，满足 Expo Dev Client 在启动阶段对 key window 的读取。',
        '    if let windowScene = application.connectedScenes.first as? UIWindowScene {',
        '      window = UIWindow(windowScene: windowScene)',
        '    } else {',
        '      window = UIWindow(frame: UIScreen.main.bounds)',
        '    }',
        '',
      ].join('\n');
      const markerIndex = contents.indexOf(startMarker);
      if (markerIndex < 0) throw new Error('Unable to locate factory.startReactNative in AppDelegate.swift.');
      if (!contents.includes('先创建窗口，满足 Expo Dev Client')) {
        const existingWindow = '    window = UIWindow(frame: UIScreen.main.bounds)';
        const existingWindowIndex = contents.lastIndexOf(existingWindow, markerIndex);
        if (existingWindowIndex >= 0) {
          contents = contents.slice(0, existingWindowIndex) + windowSetup.trimEnd() + contents.slice(existingWindowIndex + existingWindow.length);
        } else {
          contents = contents.slice(0, markerIndex) + windowSetup + contents.slice(markerIndex);
        }
      }
      contents += SCENE_DELEGATE;
      config.modResults.contents = contents;
    }
    return config;
  });
}


// 链式调用：pod版本修复 -> scene manifest -> scene appdelegate
module.exports = (config) => withPodDeploymentTargetFix(withSceneAppDelegate(withSceneManifest(config)));
