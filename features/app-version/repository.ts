import * as Application from "expo-application";
import Constants from "expo-constants";
import { Platform } from "react-native";

import { unwrapApiResult } from "@/api";
import { appApi } from "@/api/modules";
import type { AppVersionVO } from "@/api/modules/openapi-types";

import type { AppVersionCheckResult } from "./types";

function normalizeVersion(value?: string | null) {
  const normalized = value?.trim();
  return normalized && normalized.length > 0 ? normalized : undefined;
}

function getPlatformCode() {
  if (Platform.OS === "android") {
    return 2;
  }

  if (Platform.OS === "ios") {
    return 1;
  }

  return 0;
}

function compareSemverLike(left: string, right: string) {
  const leftTokens = left.split(".").map((token) => Number.parseInt(token, 10));
  const rightTokens = right
    .split(".")
    .map((token) => Number.parseInt(token, 10));
  const tokenLength = Math.max(leftTokens.length, rightTokens.length);

  for (let index = 0; index < tokenLength; index += 1) {
    const leftValue = Number.isFinite(leftTokens[index])
      ? leftTokens[index]
      : 0;
    const rightValue = Number.isFinite(rightTokens[index])
      ? rightTokens[index]
      : 0;

    if (leftValue > rightValue) {
      return 1;
    }

    if (leftValue < rightValue) {
      return -1;
    }
  }

  return 0;
}

function hasNewerVersion(currentVersion: string, latestVersion?: string) {
  const current = normalizeVersion(currentVersion)?.replace(/^v/i, "");
  const latest = normalizeVersion(latestVersion)?.replace(/^v/i, "");

  if (!current || !latest) {
    return false;
  }

  const semverLikePattern = /^\d+(\.\d+)*$/;
  const currentIsSemverLike = semverLikePattern.test(current);
  const latestIsSemverLike = semverLikePattern.test(latest);

  if (currentIsSemverLike && latestIsSemverLike) {
    return compareSemverLike(current, latest) < 0;
  }

  return false;
}

function mapVersionPayload(data?: AppVersionVO | null) {
  if (!data || typeof data !== "object") {
    return null;
  }

  const latestVersion = normalizeVersion(data.versionCode)?.replace(/^v/i, "");
  const title = normalizeVersion(data.title);
  const content = normalizeVersion(data.content);
  const downloadUrl =
    normalizeVersion(data.downloadUrl) ?? normalizeVersion(data.qrCodeUrl);

  return {
    latestVersion,
    title,
    content,
    downloadUrl,
    updateType:
      Number(data.updateType) === 2
        ? 2
        : Number(data.updateType) === 1
          ? 1
          : undefined,
  };
}

export function getCurrentAppVersion() {
  return (
    normalizeVersion(Application.nativeApplicationVersion) ||
    normalizeVersion(Constants.expoConfig?.version) ||
    normalizeVersion(Constants.manifest2?.extra?.expoClient?.version) ||
    "1.0.0"
  );
}

export function getCurrentAppBuildVersion() {
  const nativeBuildVersion = normalizeVersion(Application.nativeBuildVersion);

  if (nativeBuildVersion) {
    return nativeBuildVersion;
  }

  if (Platform.OS === "ios") {
    return normalizeVersion(Constants.expoConfig?.ios?.buildNumber);
  }

  if (Platform.OS === "android") {
    const versionCode = Constants.expoConfig?.android?.versionCode;

    if (typeof versionCode === "number" && Number.isFinite(versionCode)) {
      return String(versionCode);
    }
  }

  return undefined;
}

export function getCurrentAppVersionDisplay() {
  const appVersion = getCurrentAppVersion();
  const buildVersion = getCurrentAppBuildVersion();

  // return buildVersion ? `${appVersion} (${buildVersion})` : appVersion;
  return buildVersion ? `${appVersion}` : appVersion;
}

export async function checkAppVersion(options?: {
  silent?: boolean;
}): Promise<AppVersionCheckResult> {
  const currentVersion = getCurrentAppVersion();
  const platformCandidates = Array.from(new Set([getPlatformCode(), 0]));
  let payload: {
    latestVersion?: string;
    title?: string;
    content?: string;
    downloadUrl?: string;
    updateType?: number;
  } | null = null;

  for (const platform of platformCandidates) {
    const result = await appApi.getVersion(platform, undefined, {
      skipAuth: true,
      skipAuthRefresh: true,
      allowBusinessError: options?.silent,
    });
    const data = unwrapApiResult<AppVersionVO | undefined>(result, {
      allowEmpty: true,
      fallbackMessage: "检查更新失败。",
    });
    payload = mapVersionPayload(data ?? null);

    if (
      payload?.latestVersion ||
      payload?.downloadUrl ||
      payload?.title ||
      payload?.content
    ) {
      break;
    }
  }

  const hasUpdate = hasNewerVersion(currentVersion, payload?.latestVersion);

  return {
    hasUpdate,
    currentVersion,
    latestVersion: payload?.latestVersion,
    title: payload?.title,
    content: payload?.content,
    downloadUrl: payload?.downloadUrl,
    updateType: payload?.updateType,
  };
}
