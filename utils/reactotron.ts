import { Platform } from "react-native";

export const isDev = __DEV__;

/**
 * Project-owned Reactotron setup. Override the host or plugin options here
 * without changing the shared template package.
 *
 * 注意：reactotron-react-native 是原生专用包（直接引用 react-native），
 * 必须在非 web 平台再 require，否则浏览器打开 Metro 端口时 web 入口会崩溃。
 */
export const reactotron = (() => {
  if (!isDev || Platform.OS === "web") {
    return undefined;
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Reactotron = require("reactotron-react-native").default;
  return Reactotron.configure({ name: "Expo App" })
    .useReactNative({
      asyncStorage: false,
      devTools: false,
      editor: false,
      networking: true,
      overlay: true,
      storybook: false,
    })
    .connect();
})();
