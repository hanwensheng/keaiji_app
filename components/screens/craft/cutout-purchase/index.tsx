import { Image, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { useBottomSafeSpacing } from "@/hooks/use-bottom-safe-spacing";
import { useDesignScale } from "@/hooks/use-design-scale";
import { useCutoutPurchaseLogic } from "./index.logic";

export function CutoutPurchaseScreen() {
  const {
    router,
    content,
    selected,
    selectedId,
    setSelectedId,
    noticesVisible,
    setNoticesVisible,
    purchase,
  } = useCutoutPurchaseLogic();
  const { scaleSize: s } = useDesignScale();
  const insets = useSafeAreaInsets();
  const bottom = useBottomSafeSpacing({ minimum: s(16) });
  return (
    <View
      style={{ flex: 1, backgroundColor: "#F7F8FA", paddingTop: insets.top }}
    >
      <View
        style={{
          height: s(48),
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Pressable
          accessibilityLabel="返回"
          onPress={() => router.back()}
          style={{ position: "absolute", left: s(20), paddingRight: 20 }}
        >
          <Text style={{ fontSize: s(28), color: "#222" }}>‹</Text>
        </Pressable>
        <Text style={{ fontSize: s(16), color: "#666" }}>抠图权益</Text>
      </View>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: s(20),
          paddingBottom: s(12),
        }}
      >
        <View
          style={{
            height: s(150),
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: s(18),
          }}
        >
          {content.headerImageUri ? (
            <Image
              source={{ uri: content.headerImageUri }}
              resizeMode="contain"
              style={{ width: s(125), height: s(125) }}
            />
          ) : null}
          <View>
            <Text
              style={{ fontSize: s(24), fontWeight: "700", color: "#1C1C1E" }}
            >
              {content.title}
            </Text>
            <Text style={{ marginTop: s(8), fontSize: s(14), color: "#555" }}>
              {content.subtitle}
            </Text>
          </View>
        </View>
        {content.packages.map((item) => (
          <Pressable
            key={item.id}
            onPress={() => setSelectedId(item.id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: selectedId === item.id }}
            style={{
              minHeight: s(100),
              marginBottom: s(12),
              borderRadius: s(7),
              borderWidth: 1,
              borderColor: selectedId === item.id ? "#222" : "#E4E4E4",
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: s(24),
              backgroundColor: "#FAFBFC",
            }}
          >
            {item.badge ? (
              <Text
                style={{
                  position: "absolute",
                  right: 0,
                  top: 0,
                  overflow: "hidden",
                  backgroundColor: "#E7C479",
                  color: "#332A1A",
                  fontSize: s(10),
                  paddingHorizontal: s(8),
                  paddingVertical: s(3),
                }}
              >
                {item.badge}
              </Text>
            ) : null}
            <View style={{ width: s(70) }}>
              <Text
                style={{ color: "#171719", fontSize: s(30), fontWeight: "700" }}
              >
                <Text style={{ fontSize: s(12) }}>¥</Text>
                {item.price}
              </Text>
              <Text style={{ color: "#444", fontSize: s(12) }}>
                {item.count}次
              </Text>
            </View>
            <View
              style={{
                width: 1,
                height: s(36),
                backgroundColor: "#DDD",
                marginRight: s(20),
              }}
            />
            <Text style={{ flex: 1, color: "#333", fontSize: s(12) }}>
              {item.description}
            </Text>
            <Text style={{ color: "#222", fontSize: s(18) }}>
              {selectedId === item.id ? "●" : "○"}
            </Text>
          </Pressable>
        ))}
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-around",
            marginTop: s(12),
          }}
        >
          {["快速抠图", "高清输出", "安全可靠"].map((label) => (
            <Text
              key={label}
              style={{
                textAlign: "center",
                color: "#888",
                fontSize: s(12),
                lineHeight: s(22),
              }}
            >
              {label}
            </Text>
          ))}
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: s(20), paddingBottom: bottom }}>
        <Text
          style={{
            textAlign: "center",
            color: "#999",
            fontSize: s(11),
            marginBottom: s(8),
          }}
        >
          演示流程，未接入支付
        </Text>
        <Pressable
          onPress={purchase}
          style={{
            backgroundColor: "#202124",
            height: s(56),
            borderRadius: s(28),
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ color: "#fff", fontWeight: "600", fontSize: s(14) }}>
            立即购买 ¥{selected.price}（{selected.count}次）
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setNoticesVisible(true)}
          style={{ alignItems: "center", paddingTop: s(14) }}
        >
          <Text style={{ color: "#999", fontSize: s(12) }}>购买须知 ›</Text>
        </Pressable>
      </View>
      <BottomSheetModal
        visible={noticesVisible}
        onClose={() => setNoticesVisible(false)}
        overlayOpacity={0.48}
        sheetStyle={{
          backgroundColor: "#fff",
          borderTopLeftRadius: s(18),
          borderTopRightRadius: s(18),
        }}
      >
        <View
          style={{
            paddingHorizontal: s(20),
            paddingTop: s(20),
            paddingBottom: bottom,
            minHeight: s(420),
          }}
        >
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <Text style={{ fontSize: s(16), fontWeight: "600", color: "#222" }}>
              购买须知
            </Text>
            <Pressable
              onPress={() => setNoticesVisible(false)}
              accessibilityLabel="关闭购买须知"
            >
              <Text style={{ fontSize: s(26), color: "#222" }}>×</Text>
            </Pressable>
          </View>
          <ScrollView style={{ flex: 1, marginTop: s(24), maxHeight: s(340) }}>
            {content.notices.map((notice, i) => (
              <Text
                key={i}
                style={{
                  color: "#777",
                  fontSize: s(12),
                  lineHeight: s(22),
                  marginBottom: s(10),
                }}
              >
                {notice}
              </Text>
            ))}
          </ScrollView>
          <Pressable
            onPress={() => setNoticesVisible(false)}
            style={{
              height: s(56),
              borderRadius: s(28),
              backgroundColor: "#202124",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "600" }}>我知道了</Text>
          </Pressable>
        </View>
      </BottomSheetModal>
    </View>
  );
}
