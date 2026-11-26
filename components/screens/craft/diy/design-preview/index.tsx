import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  PhoneCaseDesignPreview,
  PreviewBrandMark,
} from "@/components/phone-case";
import { RotateIndicatorIcon } from "@/components/ui/app-illustrations";
import { useDesignScale } from "@/hooks/use-design-scale";

import { BackButton } from "./components/back-button";
import { useDesignPreviewLogic } from "./index.logic";

/** 预览页只组合旧版视图，状态与返回时序由逻辑层提供。 */
export function DesignPreviewScreen() {
  const insets = useSafeAreaInsets();
  const { width: stageWidth } = useWindowDimensions();
  const { scaleSize } = useDesignScale();
  const {
    payload,
    contentReady,
    title,
    isViewMode,
    summaryText,
    screenMountedAt,
    handleBack,
  } = useDesignPreviewLogic();
  const footerBottom = Math.max(insets.bottom + scaleSize(20), scaleSize(40));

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
              traceStartedAt={screenMountedAt}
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
