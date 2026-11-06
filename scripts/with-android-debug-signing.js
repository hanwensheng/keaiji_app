const { withAppBuildGradle } = require('@expo/config-plugins');

module.exports = function withAndroidDebugSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    const gradle = mod.modResults;
    if (gradle.language !== 'groovy') {
      throw new Error('Android debug signing requires a Groovy build.gradle');
    }

    const debugConfig = `        debug {
            // Keep debug builds compatible with the WeChat-registered release signature.
            def signingEnv = new Properties()
            def signingEnvFile = rootProject.file('../.env.production.local')
            if (signingEnvFile.exists()) {
                signingEnvFile.withInputStream { signingEnv.load(it) }
            }
            def signingValue = { name -> System.getenv(name) ?: signingEnv.getProperty(name) }
            def signingPath = signingValue('ANDROID_KEYSTORE_PATH') ?: 'keystore/keaiji.keystore'
            storeFile new File(signingPath).isAbsolute() ? file(signingPath) : rootProject.file('../' + signingPath)
            storePassword signingValue('ANDROID_KEYSTORE_PASSWORD')
            keyAlias signingValue('ANDROID_KEY_ALIAS') ?: 'keaiji'
            keyPassword signingValue('ANDROID_KEY_PASSWORD') ?: signingValue('ANDROID_KEYSTORE_PASSWORD')
        }`;
    const debugPattern = /        debug \{(?:\s*storeFile file\('debug\.keystore'\)|\s*\/\/ Keep debug builds compatible with the WeChat-registered release signature\.)[\s\S]*?\n        \}/;
    if (!debugPattern.test(gradle.contents)) {
      throw new Error('Could not find the Android debug signing configuration');
    }
    gradle.contents = gradle.contents.replace(debugPattern, debugConfig);
    return mod;
  });
};
