import Constants from "expo-constants";
import { NativeModules, Platform } from "react-native";

export const isDev = __DEV__;

function extractHost(raw?: string | null) {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return undefined;
  }

  const withoutProtocol = trimmed.replace(/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//, "");
  const authority = withoutProtocol.split(/[/?#]/)[0]?.trim();
  if (!authority) {
    return undefined;
  }

  // IPv6 bracket form: [::1]:8081 -> ::1
  if (authority.startsWith("[")) {
    const endBracket = authority.indexOf("]");
    return endBracket > 1 ? authority.slice(1, endBracket) : undefined;
  }

  const host = authority.split(":")[0]?.trim();
  return host || undefined;
}

function resolveReactotronHost() {
  const candidates = [
    process.env.EXPO_PUBLIC_REACTOTRON_HOST,
    Constants.expoConfig?.hostUri,
    Constants.expoGoConfig?.debuggerHost,
    (NativeModules as { SourceCode?: { scriptURL?: string } })?.SourceCode
      ?.scriptURL,
  ];

  for (const candidate of candidates) {
    const host = extractHost(candidate);
    if (host) {
      return host;
    }
  }

  return undefined;
}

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
  const host = resolveReactotronHost();
  return Reactotron.configure({
    name: "Expo App",
    ...(host ? { host } : {}),
  })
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
