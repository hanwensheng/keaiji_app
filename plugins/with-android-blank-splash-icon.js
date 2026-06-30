const fs = require('fs');
const path = require('path');
const {
  withAndroidStyles,
  withDangerousMod,
  createRunOncePlugin,
} = require('@expo/config-plugins');

const PLUGIN_NAME = 'with-android-blank-splash-icon';
const PLUGIN_VERSION = '1.0.0';
const BLANK_SPLASH_DRAWABLE_NAME = 'splashscreen_logo_blank';
const BLANK_SPLASH_DRAWABLE_XML = `<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <size android:width="1dp" android:height="1dp" />
  <solid android:color="@android:color/transparent" />
</shape>
`;

function setSplashAnimatedIcon(styles) {
  const resources = styles.resources ?? {};
  const styleEntries = Array.isArray(resources.style)
    ? resources.style
    : resources.style
      ? [resources.style]
      : [];

  const splashStyle = styleEntries.find((entry) => entry?.$?.name === 'Theme.App.SplashScreen');
  if (!splashStyle) {
    resources.style = styleEntries;
    styles.resources = resources;
    return styles;
  }

  const items = Array.isArray(splashStyle.item)
    ? splashStyle.item
    : splashStyle.item
      ? [splashStyle.item]
      : [];

  const iconItem = items.find((entry) => entry?.$?.name === 'windowSplashScreenAnimatedIcon');
  if (iconItem) {
    iconItem._ = `@drawable/${BLANK_SPLASH_DRAWABLE_NAME}`;
  } else {
    items.push({
      $: { name: 'windowSplashScreenAnimatedIcon' },
      _: `@drawable/${BLANK_SPLASH_DRAWABLE_NAME}`,
    });
  }

  splashStyle.item = items;
  resources.style = styleEntries;
  styles.resources = resources;
  return styles;
}

const withBlankSplashDrawable = (config) =>
  withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const drawableDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
        'drawable'
      );

      await fs.promises.mkdir(drawableDir, { recursive: true });
      await fs.promises.writeFile(
        path.join(drawableDir, `${BLANK_SPLASH_DRAWABLE_NAME}.xml`),
        BLANK_SPLASH_DRAWABLE_XML,
        'utf8'
      );

      return modConfig;
    },
  ]);

const withAndroidBlankSplashIcon = (config) => {
  config = withAndroidStyles(config, (modConfig) => {
    modConfig.modResults = setSplashAnimatedIcon(modConfig.modResults);
    return modConfig;
  });

  config = withBlankSplashDrawable(config);

  return config;
};

module.exports = createRunOncePlugin(withAndroidBlankSplashIcon, PLUGIN_NAME, PLUGIN_VERSION);
