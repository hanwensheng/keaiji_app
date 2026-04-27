const appJson = require('./app.json');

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

module.exports = () => {
  const wechatAppId = process.env.EXPO_PUBLIC_WECHAT_APP_ID?.trim() || '';
  const universalLink = process.env.EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK?.trim() || '';
  const expo = { ...appJson.expo };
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

  return {
    ...appJson,
    expo,
  };
};
