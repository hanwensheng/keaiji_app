import { useCallback, useEffect, useRef, useState } from "react";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import type { ParamListBase } from "@react-navigation/native";
import {
  Image,
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useFocusEffect, useNavigation, useRouter } from "expo-router";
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
const PAGE_SIZE = 20;

export function HotWorksScreen() {
  const router = useRouter();
  const navigation = useNavigation<BottomTabNavigationProp<ParamListBase>>();
  const [refreshVersion, setRefreshVersion] = useState(0);
  const requestVersion = useRef(0);
  const listRef = useRef<FlatList<HotWorkItem>>(null);
  const pagination = useRef({ page: 0, hasMore: false, busy: false });
  const insets = useSafeAreaInsets();
  const { scaleSize } = useDesignScale();
  const { width: screenWidth } = useWindowDimensions();
  const shellTopBase = insets.top + scaleSize(HOT_TOP_GAP);
  const [categories, setCategories] = useState<HotWorkCategory[]>([]);
  const [selectedTagId, setSelectedTagId] = useState<string | undefined>(
    undefined,
  );
  const selectedTagIdRef = useRef<string | undefined>(undefined);
  const [items, setItems] = useState<HotWorkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSwitchingTab, setIsSwitchingTab] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);

  useEffect(() => {
    return navigation.addListener("tabPress", () => {
      // 切入由 focus 加载；已在热门页时，再次点击也刷新。
      if (navigation.isFocused()) setRefreshVersion((version) => version + 1);
    });
  }, [navigation]);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      const version = ++requestVersion.current;

      setLoading(true);
      setIsSwitchingTab(false);
      pagination.current = { page: 0, hasMore: false, busy: true };
      setLoadingMore(false);
      setLoadMoreFailed(false);

      async function loadInitialData() {
        try {
          const nextCategories = await listHotWorkCategories();

          if (!isMounted || version !== requestVersion.current) {
            return;
          }

          setCategories(nextCategories);
          const nextSelectedTagId = nextCategories.some(
            (item) => item.id === selectedTagIdRef.current,
          )
            ? selectedTagIdRef.current
            : nextCategories[0]?.id;
          selectedTagIdRef.current = nextSelectedTagId;
          setSelectedTagId(nextSelectedTagId);

          const nextItems = await listHotWorkItems(
            nextSelectedTagId,
            1,
            PAGE_SIZE,
          );

          if (!isMounted || version !== requestVersion.current) {
            return;
          }

          setItems(nextItems);
          pagination.current = {
            page: 1,
            hasMore: nextItems.length === PAGE_SIZE,
            busy: false,
          };
          listRef.current?.scrollToOffset({ offset: 0, animated: false });
        } catch {
          // 接口错误由网络层提示，保留已展示数据供下一次点击重试。
        } finally {
          if (isMounted) {
            setLoading(false);
          }
          if (version === requestVersion.current)
            pagination.current.busy = false;
        }
      }

      void loadInitialData();

      return () => {
        isMounted = false;
        requestVersion.current++;
      };
      // 重复点击当前 Tab 时，也需要重新执行当前 focus 的加载与清理。
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [refreshVersion]),
  );

  const activeTagId = selectedTagId;

  async function handleSelectCategory(tagId?: string) {
    if (tagId === activeTagId && !loading) {
      return;
    }

    selectedTagIdRef.current = tagId;
    setSelectedTagId(tagId);
    setItems([]);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
    pagination.current = { page: 0, hasMore: false, busy: true };
    setLoadingMore(false);
    setLoadMoreFailed(false);
    setLoading(false);
    setIsSwitchingTab(true);
    const version = ++requestVersion.current;

    try {
      const nextItems = await listHotWorkItems(tagId, 1, PAGE_SIZE);
      if (version === requestVersion.current) {
        setItems(nextItems);
        pagination.current = {
          page: 1,
          hasMore: nextItems.length === PAGE_SIZE,
          busy: false,
        };
      }
    } catch {
      // 接口错误由网络层提示。
    } finally {
      if (version === requestVersion.current) {
        setIsSwitchingTab(false);
        pagination.current.busy = false;
      }
    }
  }

  async function handleLoadMore(retry = false) {
    if (
      !navigation.isFocused() ||
      pagination.current.busy ||
      !pagination.current.hasMore ||
      (loadMoreFailed && !retry)
    )
      return;

    const version = requestVersion.current;
    const nextPage = pagination.current.page + 1;
    pagination.current.busy = true;
    setLoadingMore(true);
    setLoadMoreFailed(false);
    try {
      const nextItems = await listHotWorkItems(
        selectedTagIdRef.current,
        nextPage,
        PAGE_SIZE,
      );
      if (version !== requestVersion.current) return;
      setItems((previous) => {
        const existingIds = new Set(previous.map((item) => item.id));
        return [
          ...previous,
          ...nextItems.filter((item) => !existingIds.has(item.id)),
        ];
      });
      pagination.current = {
        page: nextPage,
        hasMore: nextItems.length === PAGE_SIZE,
        busy: false,
      };
    } catch {
      if (version === requestVersion.current) setLoadMoreFailed(true);
    } finally {
      if (version === requestVersion.current) {
        pagination.current.busy = false;
        setLoadingMore(false);
      }
    }
  }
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

      <FlatList
        ref={listRef}
        style={{ flex: 1 }}
        data={items}
        numColumns={2}
        keyExtractor={(item) => item.id}
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: scaleSize(20),
          paddingBottom: scaleSize(80) + insets.bottom,
        }}
        columnWrapperStyle={{
          justifyContent: "space-between",
          marginBottom: scaleSize(12),
        }}
        onEndReached={() => void handleLoadMore()}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          !loading && !isSwitchingTab ? (
            <EmptyData
              title="暂无数据"
              mode="empty"
              minHeight={scaleSize(420)}
            />
          ) : null
        }
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator
              style={{ paddingVertical: scaleSize(16) }}
              color="#999999"
            />
          ) : loadMoreFailed ? (
            <Pressable
              onPress={() => void handleLoadMore(true)}
              style={{ paddingVertical: scaleSize(16) }}
            >
              <Text style={{ textAlign: "center", color: "#626262" }}>
                加载失败，点击重试
              </Text>
            </Pressable>
          ) : null
        }
        renderItem={({ item }) => (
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
        )}
      />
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
