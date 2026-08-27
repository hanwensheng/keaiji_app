import Reactotron from "reactotron-react-native";
export const isDev = __DEV__;

/**
 * Project-owned Reactotron setup. Override the host or plugin options here
 * without changing the shared template package.
 */
export const reactotron = isDev
  ? Reactotron.configure({ name: "Expo App" })
      .useReactNative({
        asyncStorage: false,
        devTools: false,
        editor: false,
        networking: true,
        overlay: true,
        storybook: false,
      })
      .connect()
  : undefined;
