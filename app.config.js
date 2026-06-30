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

  const plugins = Array.isArray(expo.plugins) ? [...expo.plugins] : [];
  const hasBlankSplashPlugin = plugins.some((pluginItem) => {
    const pluginName = Array.isArray(pluginItem) ? pluginItem[0] : pluginItem;
    return pluginName === './plugins/with-android-blank-splash-icon';
  });

  if (!hasBlankSplashPlugin) {
    plugins.push('./plugins/with-android-blank-splash-icon');
  }

  expo.plugins = plugins;

  return expo;
};
