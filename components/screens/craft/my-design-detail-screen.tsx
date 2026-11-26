import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import { case3dElapsedMs, case3dTrace } from "@/api";
import {
  PhoneCaseDesignPreview,
  PreviewBrandMark,
} from "@/components/phone-case";
import { RotateIndicatorIcon } from "@/components/ui/app-illustrations";
import {
  findCatalogModelById,
  listCatalogBrands,
  type CatalogBrand,
} from "@/features/catalog";
import {
  loadUserDesignById,
  type UserDesignRecord,
} from "@/features/my-designs";
import { useDesignScale } from "@/hooks/use-design-scale";

function BackIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 5L8 12L15 19"
        stroke="#FFFFFF"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function getSingleParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function formatUpdatedAt(value?: string) {
  if (!value) {
    return "";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  const pad = (input: number) => input.toString().padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function resolveBrandLogoFromCatalog(
  brandName: string | undefined,
  catalogBrands: CatalogBrand[],
) {
  const normalizedBrandName = brandName?.trim().toLowerCase();
  return normalizedBrandName
    ? catalogBrands.find(
        (brand) => brand.label.trim().toLowerCase() === normalizedBrandName,
      )?.logoUri
    : undefined;
}

function isHistoricalCompositedModel(design: UserDesignRecord) {
  if (design.showModelType) {
    return design.showModelType === "composited-model";
  }

  // Earlier clients uploaded a freshly exported `order-show-model-*` GLB with
  // the DIY textures embedded. Keep those records stable during the migration.
  return /(?:^|[/_-])(?:order|diy)-show-model[-_]/i.test(
    design.showModel ?? "",
  );
}

type MyDesignRenderPlan = {
  /** 用于 3D 展示的模型;缺印刷图又无合成模型时为 undefined,降级显示平面效果图。 */
  modelUrl?: string;
  /** 期望把印刷图作为纹理叠加到裸板模型上。 */
  overlayPrintLayers: boolean;
  backgroundTextureUri?: string;
  foregroundTextureUri?: string;
  /** 平面降级图。必填:buildDesignRenderPlan 所有分支都必须显式给出,值可随设计记录为 undefined。 */
  fallbackImageUri: string | undefined;
  reason: string;
};

/**
 * “我的设计”详情 3D 渲染契约(集中判定,避免散落):
 * - showModelType 明确时以其为准;
 * - 历史合成 GLB(order/diy-show-model-*)本身已含图案,直接展示、不叠加印刷图;
 * - 裸板模型必须靠 printImg 叠加还原设计;缺少印刷图(旧数据字段不齐/上传缺失)
 *   无法在 3D 上重建,降级显示服务端效果图 showImg,而不是渲染一只“裸空壳”。
 */
function buildDesignRenderPlan(
  design: UserDesignRecord,
  catalogFallbackModelUrl?: string,
): MyDesignRenderPlan {
  const modelUrl = design.showModel?.trim() || catalogFallbackModelUrl;
  const hasPrint = Boolean(design.printImg1);

  if (!modelUrl) {
    return {
      overlayPrintLayers: false,
      fallbackImageUri: design.showImg,
      reason: "no-model",
    };
  }

  if (isHistoricalCompositedModel(design)) {
    return {
      modelUrl,
      overlayPrintLayers: false,
      fallbackImageUri: design.showImg,
      reason: "composited-model",
    };
  }

  if (!hasPrint) {
    return {
      modelUrl: undefined,
      overlayPrintLayers: false,
      fallbackImageUri: design.showImg,
      reason: "missing-print",
    };
  }

  const dualLayer = Boolean(design.printImg2);

  return {
    modelUrl,
    overlayPrintLayers: true,
    backgroundTextureUri: dualLayer ? design.printImg1 : undefined,
    foregroundTextureUri: dualLayer ? design.printImg2 : design.printImg1,
    fallbackImageUri: design.showImg,
    reason: dualLayer ? "raw-model-dual" : "raw-model-single",
  };
}

export function MyDesignDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ designId?: string | string[] }>();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const { scaleSize } = useDesignScale();
  const [design, setDesign] = useState<UserDesignRecord | null>(null);
  const [brandLogoUri, setBrandLogoUri] = useState<string | undefined>();
  const [fallbackModelUrl, setFallbackModelUrl] = useState<
    string | undefined
  >();
  const [modelResolutionPending, setModelResolutionPending] = useState(false);
  const designId = getSingleParam(params.designId);
  const screenMountedAtRef = useRef(Date.now());
  const goBackToMyDesigns = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace({
      pathname: "/home",
      // 清除支付成功页带回的草稿恢复上下文，避免首页再次按已支付 draftId
      // 恢复制作流程；详情返回只应落到“我的设计”列表。
      params: {
        tab: "my-designs",
        draftId: undefined,
        model: undefined,
        brand: undefined,
        preserveSubmittedDraft: undefined,
        submitOnReady: undefined,
      },
    });
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      if (!designId) {
        goBackToMyDesigns();
        return undefined;
      }

      // Do not render the previous design's flat fallback while the new
      // detail/model lookup is in flight. The preview decides between 3D and
      // showImg only after model resolution has completed.
      setDesign(null);
      setFallbackModelUrl(undefined);
      setModelResolutionPending(true);

      const detailQueryStartedAt = Date.now();
      case3dTrace("我的设计", "详情查询开始", {
        platform: Platform.OS,
      });
      void loadUserDesignById(designId)
        .then(async (nextDesign) => {
          case3dTrace("我的设计", "详情查询完成", {
            platform: Platform.OS,
            durationMs: case3dElapsedMs(detailQueryStartedAt),
            hasModel: Boolean(nextDesign.showModel),
            hasModelId: Boolean(nextDesign.modelId),
          });
          if (cancelled) {
            return;
          }

          setDesign(nextDesign);
          setFallbackModelUrl(undefined);
          setModelResolutionPending(
            !nextDesign.showModel && Boolean(nextDesign.modelId),
          );

          if (!nextDesign.showModel && nextDesign.modelId) {
            const catalogQueryStartedAt = Date.now();
            case3dTrace("我的设计", "目录模型查询开始", {
              platform: Platform.OS,
            });
            try {
              const catalogModel = await findCatalogModelById(
                nextDesign.modelId,
                nextDesign.brandId,
              );
              case3dTrace("我的设计", "目录模型查询完成", {
                platform: Platform.OS,
                durationMs: case3dElapsedMs(catalogQueryStartedAt),
                found: Boolean(catalogModel?.caseModelGlbUri),
              });
              if (!cancelled) {
                setFallbackModelUrl(catalogModel?.caseModelGlbUri);
                setModelResolutionPending(false);
              }
            } catch {
              case3dTrace(
                "我的设计",
                "目录模型查询失败",
                {
                  platform: Platform.OS,
                  durationMs: case3dElapsedMs(catalogQueryStartedAt),
                },
                "warn",
              );
              if (!cancelled) {
                setFallbackModelUrl(undefined);
                setModelResolutionPending(false);
              }
            }
          }

          if (!nextDesign.brandName) {
            setBrandLogoUri(undefined);
            return;
          }

          try {
            const brands = await listCatalogBrands();
            if (!cancelled) {
              setBrandLogoUri(
                resolveBrandLogoFromCatalog(nextDesign.brandName, brands),
              );
            }
          } catch {
            if (!cancelled) {
              setBrandLogoUri(undefined);
            }
          }
        })
        .catch((error) => {
          case3dTrace(
            "我的设计",
            "详情查询失败",
            {
              platform: Platform.OS,
              durationMs: case3dElapsedMs(detailQueryStartedAt),
              message: error instanceof Error ? error.message : String(error),
            },
            "error",
          );
          if (!cancelled) {
            goBackToMyDesigns();
          }
        });

      return () => {
        cancelled = true;
      };
    }, [designId, goBackToMyDesigns]),
  );

  if (!design) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#000000",
        }}
      >
        <ActivityIndicator size="small" color="#FFFFFF" />
      </View>
    );
  }

  const footerBottom = Math.max(insets.bottom + scaleSize(20), scaleSize(40));
  const renderPlan = buildDesignRenderPlan(design, fallbackModelUrl);

  return (
    <View style={{ flex: 1, backgroundColor: "#000000" }}>
      <View
        style={{
          paddingTop: insets.top + scaleSize(10),
          paddingHorizontal: scaleSize(12),
          paddingBottom: scaleSize(12),
          flexDirection: "row",
          alignItems: "center",
        }}
      >
        <Pressable
          onPress={goBackToMyDesigns}
          style={{
            width: scaleSize(24),
            height: scaleSize(24),
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <BackIcon size={scaleSize(24)} />
        </Pressable>
        <Text
          style={{
            marginLeft: scaleSize(8),
            color: "#FFFFFF",
            fontSize: scaleSize(16),
            fontWeight: "500",
            includeFontPadding: false,
          }}
        >
          我的设计
        </Text>
      </View>

      <View
        style={{ flex: 1, alignItems: "center", backgroundColor: "#000000" }}
      >
        <View
          style={{ width: screenWidth, flex: 1, backgroundColor: "#000000" }}
        >
          <PhoneCaseDesignPreview
            modelUrl={renderPlan.modelUrl}
            traceStartedAt={screenMountedAtRef.current}
            backgroundTextureUri={
              renderPlan.overlayPrintLayers
                ? renderPlan.backgroundTextureUri
                : undefined
            }
            backgroundLayerOpacity={1}
            foregroundTextureUri={
              renderPlan.overlayPrintLayers
                ? renderPlan.foregroundTextureUri
                : undefined
            }
            fallbackImageUri={renderPlan.fallbackImageUri}
            allowZRotation
            autoRotateOnReady
            deferModelMount
            backgroundColor="#000000"
            presentationMode="blackGrid"
            modelCacheStrategy="cache-first"
            expectModel={modelResolutionPending || Boolean(renderPlan.modelUrl)}
            hideModelFallbackMessage
            style={{
              width: "100%",
              height: "100%",
              backgroundColor: "#000000",
            }}
            imageStyle={{ width: "100%", height: "100%" }}
          />
        </View>

        <View
          style={{
            alignSelf: "stretch",
            marginTop: scaleSize(14),
            marginBottom: footerBottom,
            minHeight: scaleSize(62),
            paddingHorizontal: scaleSize(18),
            paddingVertical: scaleSize(8),
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              minWidth: 0,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                minWidth: 0,
              }}
            >
              <PreviewBrandMark
                brandName={design.brandName}
                brandLogoUri={brandLogoUri}
                size={scaleSize(16)}
                color="#FFFFFF"
              />
              <Text
                numberOfLines={1}
                style={{
                  flexShrink: 1,
                  marginLeft: design.brandName ? scaleSize(8) : 0,
                  color: "#FFFFFF",
                  fontSize: scaleSize(12),
                  fontWeight: "500",
                }}
              >
                {design.modelName}
              </Text>
            </View>
            <View style={{ marginLeft: scaleSize(12), flexShrink: 0 }}>
              <RotateIndicatorIcon size={scaleSize(20)} color="#FFFFFF" />
            </View>
          </View>
          <View
            style={{
              marginTop: scaleSize(14),
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              minWidth: 0,
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                flexShrink: 1,
                maxWidth: "60%",
                color: "#FFFFFF",
                fontSize: scaleSize(12),
              }}
            >
              {[design.effectLabel, design.materialLabel]
                .filter(Boolean)
                .join("  ") || "未完成设计配置"}
            </Text>
            {design.updatedAt ? (
              <Text
                numberOfLines={1}
                style={{
                  marginLeft: scaleSize(16),
                  flexShrink: 0,
                  color: "#FFFFFF",
                  fontSize: scaleSize(12),
                }}
              >
                {formatUpdatedAt(design.updatedAt)}
              </Text>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}
