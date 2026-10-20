// 让 iOS 的 CocoaPods 依赖走国内镜像，解决 `expo prebuild` 重新生成 Podfile 后配置丢失的问题。
//
// 1) spec 仓库：默认是官方 CDN（https://cdn.cocoapods.org/），国内访问偶发高延迟/超时；
//    改为本地 git 镜像 repo（~/.cocoapods/repos/master，对应 gitee 镜像）。
// 2) RN 预编译产物：react-native-core / react-native-dependencies / hermes 默认从
//    repo1.maven.org 下载，国内实测只有几 KB/s（一次 180MB+ 要等很久）；
//    RN 脚本支持用 ENTERPRISE_REPOSITORY 指定同构的 Maven 镜像。
const { withPodfile } = require('@expo/config-plugins');

const MARKER = 'cocoapods-cn-mirror';
const SPEC_SOURCE = "source 'https://gitee.com/mirrors/CocoaPods-Specs.git'";
const MAVEN_MIRROR = "ENV['ENTERPRISE_REPOSITORY'] ||= 'https://maven.aliyun.com/repository/central'";

const BLOCK = `# ${MARKER}: 国内镜像（由 plugins/with-cocoapods-cn-mirror.js 注入）
${SPEC_SOURCE}
${MAVEN_MIRROR}
`;

module.exports = function withCocoaPodsCnMirror(config) {
  return withPodfile(config, (config) => {
    const contents = config.modResults.contents || '';
    if (contents.includes(MARKER)) return config;

    config.modResults.contents = `${BLOCK}\n${contents}`;
    return config;
  });
};
