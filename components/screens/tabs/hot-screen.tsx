import { useEffect, useMemo, useState } from "react";
import {
  Image,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EmptyData } from "@/components/ui/empty-data";
import { useDesignScale } from "@/hooks/use-design-scale";
import {
  listHotWorkCategories,
  listHotWorkItems,
  type HotWorkCategory,
  type HotWorkItem,
} from "@/features/hot-works/data";

const HOT_TOP_GAP = 10;

export function HotWorksScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
  const { width: screenWidth } = useWindowDimensions();
  const shellTopBase = insets.top + scaleSize(HOT_TOP_GAP);
  const [categories, setCategories] = useState<HotWorkCategory[]>([]);
  const [selectedTagId, setSelectedTagId] = useState<string | undefined>(
    undefined,
  );
  const [items, setItems] = useState<HotWorkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSwitchingTab, setIsSwitchingTab] = useState(false);

  useEffect(() => {
    let isMounted = true;

    setLoading(true);

    async function loadInitialData() {
      try {
        const nextCategories = await listHotWorkCategories();

        if (!isMounted) {
          return;
        }

        setCategories(nextCategories);
        const nextSelectedTagId = nextCategories[0]?.id;
        setSelectedTagId(nextSelectedTagId);

        const nextItems = await listHotWorkItems(nextSelectedTagId);

        if (!isMounted) {
          return;
        }

        setItems(nextItems);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    void loadInitialData();

    return () => {
      isMounted = false;
    };
  }, []);

  const activeTagId = selectedTagId;

  async function handleSelectCategory(tagId?: string) {
    if (tagId === activeTagId && !loading) {
      return;
    }

    setSelectedTagId(tagId);
    setIsSwitchingTab(true);

    try {
      const nextItems = await listHotWorkItems(tagId);
      setItems(nextItems);
    } finally {
      setIsSwitchingTab(false);
    }
  }

  const visibleItems = useMemo(() => items, [items]);
  const horizontalPadding = scaleSize(20);
  const columnGap = scaleSize(12);
  const cardWidth = Math.max(
    120,
    (screenWidth - horizontalPadding * 2 - columnGap) / 2,
  );

  return (
    <View style={{ flex: 1, backgroundColor: "#ffffff" }}>
      <View
        style={{ paddingTop: shellTopBase, paddingHorizontal: scaleSize(20) }}
      >
        <ScrollView
          horizontal
          bounces={false}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            gap: scaleSize(28),
            paddingBottom: scaleSize(10),
          }}
        >
          {categories.map((item) => {
            const selected = item.id === activeTagId;

            return (
              <Pressable
                key={item.id}
                onPress={() => void handleSelectCategory(item.id)}
              >
                <Text
                  style={{
                    color: selected ? "#181818" : "#626262",
                    fontSize: scaleSize(16),
                    lineHeight: scaleSize(22),
                    fontWeight: selected ? "600" : "400",
                  }}
                >
                  {item.label}
                </Text>
                <View
                  style={{
                    marginTop: scaleSize(4),
                    height: scaleSize(2.5),
                    borderRadius: scaleSize(2),
                    backgroundColor: selected ? "#181818" : "transparent",
                  }}
                />
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: scaleSize(20),
          paddingBottom: scaleSize(20) + insets.bottom,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            justifyContent: "space-between",
            rowGap: scaleSize(12),
          }}
        >
          {visibleItems.map((item) => (
            <Pressable
              key={item.id}
              onPress={() =>
                router.push({
                  pathname: "/hot-work-detail",
                  params: {
                    id: item.id,
                    title: item.title,
                    brandName: item.brandName ?? "",
                    brandLogo: item.brandLogo ?? "",
                    modelLabel: item.modelLabel,
                    craftLabel: item.craftLabel,
                    materialLabel: item.materialLabel,
                    heatLabel: item.heatLabel,
                    previewUri: item.previewUri ?? "",
                    caseBackImageUri: item.caseBackImageUri ?? "",
                    caseModelGlbUri: item.caseModelGlbUri ?? "",
                    backgroundTextureUri: item.backgroundTextureUri ?? "",
                    foregroundTextureUri: item.foregroundTextureUri ?? "",
                  },
                })
              }
              style={{
                width: cardWidth,
                borderRadius: scaleSize(18),
                backgroundColor: "#f7f7f7",
                overflow: "hidden",
                paddingHorizontal: scaleSize(10),
                paddingTop: scaleSize(12),
                paddingBottom: scaleSize(12),
              }}
            >
              {item.previewUri ? (
                <Image
                  source={{ uri: item.previewUri }}
                  style={{
                    width: "100%",
                    height: scaleSize(166),
                  }}
                  resizeMode="contain"
                />
              ) : (
                <View
                  style={{
                    width: "100%",
                    height: scaleSize(166),
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      color: "#999999",
                      fontSize: scaleSize(12),
                      lineHeight: scaleSize(18),
                    }}
                  >
                    暂无预览图
                  </Text>
                </View>
              )}

              <View
                style={{
                  marginTop: scaleSize(6),
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <View
                  style={{
                    width: "100%",
                    minWidth: 0,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    paddingHorizontal: scaleSize(4),
                  }}
                >
                  {item.brandLogo ? (
                    <Image
                      source={{ uri: item.brandLogo }}
                      resizeMode="contain"
                      style={{
                        width: scaleSize(14),
                        height: scaleSize(14),
                        marginRight: scaleSize(4),
                      }}
                    />
                  ) : null}
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.72}
                    style={{
                      flexShrink: 1,
                      color: "#303030",
                      fontSize: scaleSize(12),
                      lineHeight: scaleSize(17),
                      textAlign: "center",
                    }}
                  >
                    {item.modelLabel}
                  </Text>
                </View>
              </View>

              <Text
                numberOfLines={1}
                style={{
                  marginTop: scaleSize(4),
                  color: "#3C3C3C",
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(16),
                  textAlign: "center",
                }}
              >
                {item.craftLabel}
              </Text>
              <Text
                numberOfLines={1}
                style={{
                  marginTop: scaleSize(2),
                  color: "#3C3C3C",
                  fontSize: scaleSize(12),
                  lineHeight: scaleSize(16),
                  textAlign: "center",
                }}
              >
                {item.materialLabel}
              </Text>
            </Pressable>
          ))}
        </View>

        {!loading && !isSwitchingTab && visibleItems.length === 0 ? (
          <EmptyData title="暂无数据" mode="empty" minHeight={scaleSize(420)} />
        ) : null}
      </ScrollView>
      {loading || isSwitchingTab ? (
        <View
          style={{
            position: "absolute",
            right: scaleSize(20),
            top: shellTopBase + scaleSize(4),
          }}
        >
          <Text
            style={{
              color: "#A4A4A4",
              fontSize: scaleSize(11),
              lineHeight: scaleSize(15),
            }}
          >
            {/* 加载中... */}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
