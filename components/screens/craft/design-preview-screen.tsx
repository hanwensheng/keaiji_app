import { useEffect, useMemo, useRef, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  ActivityIndicator,
  InteractionManager,
  Pressable,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import {
  PhoneCaseDesignPreview,
  PreviewBrandMark,
} from "@/components/phone-case";
import { RotateIndicatorIcon } from "@/components/ui/app-illustrations";
import {
  deletePreviewSession,
  readPreviewSession,
  type PreviewSessionPayload,
} from "@/features/diy/preview/session";
import { useDesignScale } from "@/hooks/use-design-scale";
import { pickFirstParam } from "@/utils/route-params";

function BackButton({
  size,
  color = "#222222",
}: {
  size: number;
  color?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15.5 4L8 12L15.5 20"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function DesignPreviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { scaleSize } = useDesignScale();
  const params = useLocalSearchParams<{
    sessionId?: string | string[];
  }>();
  const sessionId = pickFirstParam(params.sessionId) ?? null;
  const [payload, setPayload] = useState<PreviewSessionPayload | null>(null);
  const [contentReady, setContentReady] = useState(false);
  const closingRef = useRef(false);
  const closeFrameRef = useRef<number | null>(null);
  const screenMountedAtRef = useRef(Date.now());
  const sessionCleanupRef = useRef<{
    id: string | null;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);

  useEffect(() => {
    // 开发模式 effect 重放会立即 setup，不能在临时 cleanup 中提前销毁同一会话。
    if (sessionCleanupRef.current?.id === sessionId)
      clearTimeout(sessionCleanupRef.current.timer);
    const nextPayload = readPreviewSession(sessionId);

    if (!nextPayload) {
      router.back();
      return;
    }

    setPayload(nextPayload);
    // 系统返回/侧滑/路由替换也需释放编辑器临时纹理；显式返回的重复删除是幂等的。
    return () => {
      const timer = setTimeout(() => deletePreviewSession(sessionId), 0);
      sessionCleanupRef.current = { id: sessionId, timer };
    };
  }, [router, sessionId]);

  useEffect(() => {
    if (!payload) {
      setContentReady(false);
      return;
    }

    const task = InteractionManager.runAfterInteractions(() => {
      setContentReady(true);
    });

    return () => {
      task.cancel();
    };
  }, [payload]);

  useEffect(() => {
    return () => {
      if (closeFrameRef.current !== null) {
        cancelAnimationFrame(closeFrameRef.current);
      }
    };
  }, []);

  const title = payload?.title?.trim() || "预览";
  const isViewMode = title === "查看";
  const stageWidth = windowWidth;
  const footerBottom = Math.max(insets.bottom + scaleSize(20), scaleSize(40));

  const summaryText = useMemo(() => {
    if (isViewMode) {
      return payload?.effectLabel?.trim() || "当前预览";
    }

    return [payload?.modelName, payload?.effectLabel, payload?.materialLabel]
      .map((item) => item?.trim())
      .filter(Boolean)
      .join("   ");
  }, [
    isViewMode,
    payload?.effectLabel,
    payload?.materialLabel,
    payload?.modelName,
  ]);

  const handleBack = () => {
    if (closingRef.current) {
      return;
    }

    closingRef.current = true;
    setContentReady(false);
    // 会话资源由 effect cleanup 在页面离开时释放。

    // Give the native WebView a committed unmount before exposing the editor again.
    closeFrameRef.current = requestAnimationFrame(() => {
      closeFrameRef.current = requestAnimationFrame(() => {
        closeFrameRef.current = null;
        if (router.canGoBack()) {
          router.back();
        }
      });
    });
  };

  if (!payload) {
    return <View style={{ flex: 1, backgroundColor: "#000000" }}></View>;
  }

  const brandLogoUri = payload.brandLogoUri?.trim();

  return (
    <View style={{ flex: 1, backgroundColor: "#000000" }}>
      <View
        pointerEvents="box-none"
        style={{
          paddingTop: insets.top,
          paddingHorizontal: scaleSize(12),
          zIndex: 100,
          elevation: 100,
        }}
      >
        <View
          style={{
            height: scaleSize(44),
            position: "relative",
            width: "100%",
            zIndex: 100,
            elevation: 100,
          }}
        >
          <View
            style={{
              position: "absolute",
              left: 0,
              top: scaleSize(10),
              zIndex: 101,
              elevation: 101,
            }}
          >
            <Pressable
              accessibilityRole="button"
              hitSlop={12}
              onPress={handleBack}
              style={{
                width: scaleSize(24),
                height: scaleSize(24),
                alignItems: "center",
                justifyContent: "center",
                zIndex: 101,
                elevation: 101,
              }}
            >
              <BackButton size={scaleSize(24)} color="#FFFFFF" />
            </Pressable>
          </View>

          <Text
            numberOfLines={1}
            onPress={handleBack}
            style={{
              position: "absolute",
              left: scaleSize(26),
              top: scaleSize(11),
              right: 0,
              color: "#FFFFFF",
              fontSize: scaleSize(16),
              fontWeight: "500",
            }}
          >
            {title}
          </Text>
        </View>
      </View>

      <View
        style={{
          flex: 1,
          paddingHorizontal: 0,
          paddingTop: scaleSize(10),
          alignItems: "center",
          justifyContent: "flex-end",
          zIndex: 1,
        }}
      >
        <View
          style={{
            width: stageWidth,
            flex: 1,
            maxWidth: "100%",
            maxHeight: "100%",
            backgroundColor: "#000000",
          }}
        >
          {contentReady && (payload.texturesReady ?? true) ? (
            <PhoneCaseDesignPreview
              modelUrl={
                payload.useModelPreview === false ? undefined : payload.modelUrl
              }
              traceStartedAt={screenMountedAtRef.current}
              baseTextureUri={payload.baseTextureUri}
              caseMaterialTextureUri={payload.caseMaterialTextureUri}
              backgroundTextureUri={payload.backgroundTextureUri}
              backgroundLayerOpacity={payload.backgroundLayerOpacity ?? 1}
              foregroundTextureUri={payload.foregroundTextureUri}
              foregroundTextureUnderRing={payload.foregroundTextureUnderRing}
              ringTextureUri={payload.ringTextureUri}
              maskTextureUri={payload.maskTextureUri}
              fallbackImageUri={payload.imageUri}
              allowZRotation={payload.allowZRotation ?? false}
              autoRotateOnReady
              deferModelMount
              backgroundColor="#000000"
              presentationMode="blackGrid"
              modelCacheStrategy="cache-first"
              expectModel={payload.useModelPreview !== false}
              style={{
                width: "100%",
                height: "100%",
                backgroundColor: "#000000",
              }}
              imageStyle={{
                width: "100%",
                height: "100%",
              }}
            />
          ) : (
            <View
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ActivityIndicator size="small" color="#FFFFFF" />
            </View>
          )}
        </View>

        <View
          style={{
            width: stageWidth,
            marginTop: scaleSize(14),
            minHeight: scaleSize(72),
            backgroundColor: "#000000",
            paddingHorizontal: scaleSize(18),
            paddingTop: scaleSize(16),
            paddingBottom: footerBottom,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {isViewMode ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text
                numberOfLines={1}
                style={{
                  color: "rgba(255,255,255,0.82)",
                  fontSize: scaleSize(12),
                  textAlign: "center",
                }}
              >
                {summaryText}
              </Text>
              <View style={{ marginLeft: scaleSize(3) }}>
                <RotateIndicatorIcon size={scaleSize(20)} color="#FFFFFF" />
              </View>
            </View>
          ) : (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {brandLogoUri ? (
                <PreviewBrandMark
                  brandName={payload.brandName}
                  brandLogoUri={brandLogoUri}
                  size={scaleSize(16)}
                />
              ) : null}
              <Text
                numberOfLines={1}
                style={{
                  marginLeft: brandLogoUri ? scaleSize(3) : 0,
                  color: "rgba(255,255,255,0.82)",
                  fontSize: scaleSize(12),
                }}
              >
                {summaryText || "当前预览"}
              </Text>
              <View style={{ marginLeft: scaleSize(3) }}>
                <RotateIndicatorIcon size={scaleSize(20)} color="#FFFFFF" />
              </View>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}
