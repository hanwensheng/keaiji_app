function toAssociatedDomain(universalLink) {
  if (!universalLink) {
    return null;
  }

  try {
    const url = new URL(universalLink);

    if (!url.hostname) {
      return null;
    }

    return `applinks:${url.hostname}`;
  } catch {
    return null;
  }
}

const withAndroidDebugSigning = require('./scripts/with-android-debug-signing');

module.exports = ({ config }) => {
  const isExpoGoMode = process.env.EXPO_GO === '1';
  const wechatAppId = process.env.EXPO_PUBLIC_WECHAT_APP_ID?.trim() || '';
  const universalLink = process.env.EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK?.trim() || '';
  const expo = { ...config };
  const schemeList = Array.isArray(expo.scheme)
    ? [...expo.scheme]
    : typeof expo.scheme === 'string' && expo.scheme
      ? [expo.scheme]
      : [];

  if (wechatAppId) {
    schemeList.push(wechatAppId);
  }

  expo.scheme = Array.from(new Set(schemeList));

  const ios = { ...(expo.ios ?? {}) };
  const associatedDomains = Array.isArray(ios.associatedDomains) ? [...ios.associatedDomains] : [];
  const associatedDomain = toAssociatedDomain(universalLink);

  if (associatedDomain) {
    associatedDomains.push(associatedDomain);
    ios.associatedDomains = Array.from(new Set(associatedDomains));
  }

  expo.ios = ios;

  if (Array.isArray(expo.plugins) && isExpoGoMode) {
    // Expo Go 模式下移除需要原生编译的微信插件，便于局域网直接扫码调试。
    expo.plugins = expo.plugins.filter((pluginItem) => {
      const pluginName = Array.isArray(pluginItem) ? pluginItem[0] : pluginItem;
      return pluginName !== 'expo-wechat';
    });
  }

  if (isExpoGoMode && expo.extra?.eas?.projectId) {
    // Expo Go 模式下移除 EAS projectId，跳过 EAS Update 远程更新检查，避免弱网环境加载中断。
    delete expo.extra.eas.projectId;
  }

  if (isExpoGoMode && expo.owner) {
    // Expo Go 模式下移除 owner 归属，避免 CLI 因未登录账号而弹出确认提示阻塞加载。
    delete expo.owner;
  }

  return withAndroidDebugSigning(expo);
};
