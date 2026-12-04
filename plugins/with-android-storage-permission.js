const { withAndroidManifest } = require('@expo/config-plugins');

const READ_EXTERNAL_STORAGE = 'android.permission.READ_EXTERNAL_STORAGE';
const MAX_SDK_VERSION = '32';

/**
 * Keep the legacy storage permission available only on Android 12 and below.
 * Android 13+ uses the system Photo Picker through expo-image-picker.
 */
module.exports = function withAndroidStoragePermission(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    const permissions = Array.isArray(manifest['uses-permission'])
      ? manifest['uses-permission']
      : [];

    const permission = permissions.find(
      (item) => item?.$?.['android:name'] === READ_EXTERNAL_STORAGE
    );

    if (permission) {
      permission.$['android:maxSdkVersion'] = MAX_SDK_VERSION;
    } else {
      permissions.push({
        $: {
          'android:name': READ_EXTERNAL_STORAGE,
          'android:maxSdkVersion': MAX_SDK_VERSION,
        },
      });
      manifest['uses-permission'] = permissions;
    }

    return config;
  });
};
