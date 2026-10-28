import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { ParamListBase } from '@react-navigation/native';
import {
  Image,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useFocusEffect, useNavigation, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EmptyData } from "@/components/ui/empty-data";
import { PreviewBrandMark } from "@/components/phone-case";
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
  const navigation = useNavigation<BottomTabNavigationProp<ParamListBase>>();
  const [refreshVersion, setRefreshVersion] = useState(0);
  const requestVersion = useRef(0);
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
    return navigation.addListener('tabPress', () => {
      // 切入由 focus 加载；已在热门页时，再次点击也刷新。
      if (navigation.isFocused()) setRefreshVersion(version => version + 1);
    });
  }, [navigation]);

  useFocusEffect(useCallback(() => {
    let isMounted = true;
    const version = ++requestVersion.current;

    setLoading(true);
    setIsSwitchingTab(false);

    async function loadInitialData() {
      try {
        const nextCategories = await listHotWorkCategories();

        if (!isMounted || version !== requestVersion.current) {
          return;
        }

        setCategories(nextCategories);
        const nextSelectedTagId = nextCategories[0]?.id;
        setSelectedTagId(nextSelectedTagId);

        const nextItems = await listHotWorkItems(nextSelectedTagId);

        if (!isMounted || version !== requestVersion.current) {
          return;
        }

        setItems(nextItems);
      } catch {
        // 接口错误由网络层提示，保留已展示数据供下一次点击重试。
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    void loadInitialData();

    return () => {
      isMounted = false;
      requestVersion.current++;
    };
    // 重复点击当前 Tab 时，也需要重新执行当前 focus 的加载与清理。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshVersion]));

  const activeTagId = selectedTagId;

  async function handleSelectCategory(tagId?: string) {
    if (tagId === activeTagId && !loading) {
      return;
    }

    setSelectedTagId(tagId);
    setIsSwitchingTab(true);
    const version = ++requestVersion.current;

    try {
      const nextItems = await listHotWorkItems(tagId);
      if (version === requestVersion.current) setItems(nextItems);
    } catch {
      // 接口错误由网络层提示。
    } finally {
      if (version === requestVersion.current) setIsSwitchingTab(false);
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
      <StatusBar style="dark" translucent backgroundColor="transparent" />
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
                    <View style={{ marginRight: scaleSize(4) }}>
                      <PreviewBrandMark
                        brandName={item.brandName}
                        brandLogoUri={item.brandLogo}
                        size={scaleSize(14)}
                      />
                    </View>
                  ) : null}
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.72}
                    style={{
                      flexShrink: 1,
                      color: "#303030",
                      fontSize: scaleSize(12),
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
            }}
          >
            {/* 加载中... */}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
