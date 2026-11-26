import { useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import { useEffect, useMemo, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import {
  PhoneCaseDesignPreview,
  PreviewBrandMark,
} from "@/components/phone-case";
import { RotateIndicatorIcon } from "@/components/ui/app-illustrations";
import {
  getHotWorkDetailById,
  type HotWorkItem,
} from "@/features/hot-works/data";
import { useDesignScale } from "@/hooks/use-design-scale";
import { pickFirstParam } from "@/utils/route-params";

function BackIcon({
  size,
  color = "#222222",
}: {
  size: number;
  color?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 5L8 12L15 19"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function ShareIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 28 28" fill="none">
      <Path
        d="M24.5012 20.1257C24.5012 21.2615 24.0594 22.3529 23.2693 23.1689C22.4792 23.9849 21.4027 24.4617 20.2674 24.4983L20.1257 24.5007H8.45898C7.32321 24.5006 6.23196 24.0589 5.41594 23.2689C4.59993 22.479 4.12312 21.4026 4.08632 20.2674L4.08398 20.1257V10.7556L4.08865 10.7019C4.09448 10.65 4.1044 10.5975 4.11957 10.5456L4.14057 10.4837L5.89348 6.10057C6.12279 5.52734 6.51263 5.03244 7.01622 4.67526C7.51981 4.31808 8.11576 4.11379 8.73257 4.0869L8.87257 4.08398H19.7127C20.33 4.08392 20.9343 4.26198 21.453 4.59681C21.9717 4.93164 22.3828 5.40901 22.6369 5.97165L22.6917 6.10057L24.4359 10.4598L24.4575 10.5193L24.4797 10.5992L24.4884 10.6459C24.4954 10.6827 24.4995 10.7194 24.5012 10.7556V20.1257ZM22.7501 11.6673H5.8334V20.1257C5.83336 20.7788 6.07678 21.4084 6.51612 21.8917C6.95546 22.3749 7.55916 22.677 8.20932 22.739L8.33532 22.7477L8.4584 22.7507H20.1251C20.8 22.7508 21.449 22.491 21.9373 22.0252C22.4257 21.5594 22.7159 20.9235 22.7477 20.2493L22.7501 20.1257V11.6673ZM16.3066 14.1797L16.369 14.2363L18.4317 16.2984C18.5855 16.4522 18.6766 16.6579 18.6871 16.8752C18.6975 17.0925 18.6266 17.3059 18.4882 17.4738L18.4317 17.5362L16.369 19.5983C16.2099 19.7562 15.9962 19.8471 15.772 19.852C15.5479 19.857 15.3304 19.7758 15.1644 19.625C14.9984 19.4743 14.8966 19.2657 14.88 19.0421C14.8634 18.8185 14.9333 18.5971 15.0752 18.4235L15.1317 18.3611L15.6993 17.7923H10.2084C9.98369 17.7922 9.76764 17.7056 9.60501 17.5506C9.44238 17.3955 9.34564 17.1838 9.33485 16.9594C9.32405 16.7349 9.40001 16.5149 9.547 16.345C9.69399 16.175 9.90074 16.0681 10.1244 16.0464L10.2084 16.0423H15.6999L15.1317 15.4736C14.978 15.3198 14.8871 15.1143 14.8766 14.8971C14.8661 14.6799 14.9369 14.4666 15.0752 14.2987L15.1317 14.2363C15.2855 14.0826 15.491 13.9916 15.7082 13.9812C15.9254 13.9707 16.1387 14.0415 16.3066 14.1797ZM19.7127 5.83398H8.87257C8.59881 5.83381 8.33054 5.91069 8.09843 6.05584C7.86632 6.20098 7.67975 6.40853 7.56007 6.65473L7.51807 6.75098L6.25107 9.91732H22.3336L21.0672 6.75098C20.9721 6.51309 20.8161 6.30443 20.6147 6.14601C20.4134 5.98759 20.1739 5.885 19.9203 5.84857L19.8177 5.83748L19.7127 5.83398Z"
        fill="#222222"
      />
    </Svg>
  );
}

export function HotWorkDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
  const { width: screenWidth } = useWindowDimensions();
  const params = useLocalSearchParams<{
    title?: string | string[];
    brandName?: string | string[];
    brandLogo?: string | string[];
    modelLabel?: string | string[];
    craftLabel?: string | string[];
    materialLabel?: string | string[];
    heatLabel?: string | string[];
    previewUri?: string | string[];
    caseBackImageUri?: string | string[];
    caseModelGlbUri?: string | string[];
    backgroundTextureUri?: string | string[];
    foregroundTextureUri?: string | string[];
    id?: string | string[];
  }>();

  const id = pickFirstParam(params.id);
  const title = pickFirstParam(params.title) || "";
  const brandName = pickFirstParam(params.brandName) || "";
  const brandLogo = pickFirstParam(params.brandLogo)?.trim() || "";
  const modelLabel = pickFirstParam(params.modelLabel) || "";
  const craftLabel = pickFirstParam(params.craftLabel) || "";
  const materialLabel = pickFirstParam(params.materialLabel) || "";
  const heatLabel = pickFirstParam(params.heatLabel) || "";
  const previewUri = pickFirstParam(params.previewUri) || "";
  const caseBackImageUri = pickFirstParam(params.caseBackImageUri) || "";
  const caseModelGlbUri = pickFirstParam(params.caseModelGlbUri) || "";
  const backgroundTextureUri =
    pickFirstParam(params.backgroundTextureUri) || "";
  const foregroundTextureUri =
    pickFirstParam(params.foregroundTextureUri) || "";
  const fallbackDetail = useMemo<HotWorkItem | undefined>(() => {
    if (!id) {
      return undefined;
    }

    return {
      id,
      title,
      categories: heatLabel ? [heatLabel] : [],
      brandName: brandName || undefined,
      brandLogo: brandLogo || undefined,
      modelLabel,
      craftLabel,
      materialLabel,
      heatLabel,
      previewUri: previewUri || undefined,
      caseBackImageUri: caseBackImageUri || undefined,
      caseModelGlbUri: caseModelGlbUri || undefined,
      backgroundTextureUri: backgroundTextureUri || undefined,
      foregroundTextureUri: foregroundTextureUri || undefined,
    };
  }, [
    backgroundTextureUri,
    brandLogo,
    brandName,
    caseBackImageUri,
    caseModelGlbUri,
    craftLabel,
    foregroundTextureUri,
    heatLabel,
    id,
    materialLabel,
    modelLabel,
    previewUri,
    title,
  ]);
  const [detail, setDetail] = useState<HotWorkItem | undefined>(fallbackDetail);
  const shouldExpectModelPreview = Boolean(detail?.caseModelGlbUri);
  const hasPreviewVisual = Boolean(
    detail?.previewUri || detail?.caseModelGlbUri,
  );

  useEffect(() => {
    let isMounted = true;

    if (!id) {
      setDetail(fallbackDetail);
      return () => {
        isMounted = false;
      };
    }

    const detailId = id;

    async function loadDetail() {
      const nextDetail = await getHotWorkDetailById(detailId, fallbackDetail);

      if (isMounted) {
        setDetail(nextDetail ?? fallbackDetail);
      }
    }

    void loadDetail();

    return () => {
      isMounted = false;
    };
  }, [fallbackDetail, id]);

  const imageWidth = screenWidth;
  const footerBottom = Math.max(insets.bottom + scaleSize(20), scaleSize(40));

  return (
    <View style={{ flex: 1, backgroundColor: "#000000" }}>
      <View
        style={{
          paddingTop: insets.top + scaleSize(10),
          paddingHorizontal: scaleSize(14),
          paddingBottom: scaleSize(10),
          flexDirection: "row",
          alignItems: "center",
        }}
      >
        <Pressable
          onPress={() => router.back()}
          style={{
            width: scaleSize(24),
            height: scaleSize(24),
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <BackIcon size={scaleSize(24)} color="#FFFFFF" />
        </Pressable>

        <Text
          style={{
            marginLeft: scaleSize(8),
            flex: 1,
            color: "#FFFFFF",
            fontSize: scaleSize(16),
            fontWeight: "600",
          }}
        >
          作品详情
        </Text>

        {/* <Pressable
          style={{
            width: scaleSize(28),
            height: scaleSize(28),
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <ShareIcon size={scaleSize(19)} />
        </Pressable> */}
      </View>

      <View
        style={{ flex: 1, alignItems: "center", backgroundColor: "#000000" }}
      >
        {detail && hasPreviewVisual ? (
          <View
            style={{
              width: imageWidth,
              flex: 1,
              backgroundColor: "#000000",
            }}
          >
            <PhoneCaseDesignPreview
              modelUrl={detail.caseModelGlbUri}
              backgroundTextureUri={detail.backgroundTextureUri}
              foregroundTextureUri={detail.foregroundTextureUri}
              renderModelAsAuthored={
                !detail.backgroundTextureUri && !detail.foregroundTextureUri
              }
              fallbackImageUri={detail.previewUri}
              allowZRotation
              autoRotateOnReady
              deferModelMount
              backgroundColor="#000000"
              presentationMode="blackGrid"
              modelCacheStrategy="cache-first"
              expectModel={shouldExpectModelPreview}
              hideModelFallbackMessage
              style={{
                width: "100%",
                height: "100%",
                backgroundColor: "#000000",
              }}
              imageStyle={{ width: "100%", height: "100%" }}
            />
          </View>
        ) : (
          <View
            style={{
              width: imageWidth,
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text
              style={{
                color: "rgba(255,255,255,0.58)",
                fontSize: scaleSize(14),
              }}
            >
              暂无预览图
            </Text>
          </View>
        )}

        <View
          style={{
            width: imageWidth,
            marginTop: scaleSize(14),
            minHeight: scaleSize(72),
            backgroundColor: "#000000",
            paddingHorizontal: scaleSize(18),
            paddingTop: scaleSize(16),
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            paddingBottom: footerBottom,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              maxWidth: imageWidth - scaleSize(72),
            }}
          >
            {detail?.brandLogo ? (
              <PreviewBrandMark
                brandName={detail.brandName}
                brandLogoUri={detail.brandLogo}
                size={scaleSize(16)}
              />
            ) : null}
            <Text
              numberOfLines={1}
              style={{
                marginLeft: scaleSize(8),
                color: "rgba(255,255,255,0.82)",
                fontSize: scaleSize(12),
                flexShrink: 1,
              }}
            >
              {[detail?.modelLabel, detail?.craftLabel, detail?.materialLabel]
                .filter(Boolean)
                .join("   ")}
            </Text>
          </View>
          <View style={{ marginLeft: scaleSize(3) }}>
            <RotateIndicatorIcon size={scaleSize(20)} color="#FFFFFF" />
          </View>
        </View>
      </View>
    </View>
  );
}
