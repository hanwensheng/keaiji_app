import { useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { SvgXml } from "react-native-svg";

import {
  MineCard,
  MineCheckCircleIcon,
  MineCircleIcon,
  MineEditIcon,
  MinePageShell,
  MinePrimaryButton,
} from "@/components/mine";
import { ConfirmDialogModal } from "@/components/ui/confirm-dialog-modal";
import { showGlobalToast } from "@/components/ui/toast-service";
import {
  maskPhoneNumber,
  setSelectedOrderAddressId,
  useAccountProfile,
} from "@/features/account";
import { updateOrderAddress } from "@/features/order";
import { useDesignScale } from "@/hooks/use-design-scale";
import { useSafeRouterBack } from "@/hooks/use-safe-router-back";

const ADDRESS_EMPTY_STATE_SVG = `
<svg width="169" height="159" viewBox="0 0 169 159" fill="none" xmlns="http://www.w3.org/2000/svg">
<path d="M52.9587 131.355C54.3849 130.746 55.4183 129.878 56.059 128.752C56.4001 128.101 56.6584 127.337 56.8444 126.448H57.4852V129.971C57.4852 130.777 57.8675 131.19 58.6323 131.19H60.2858C60.7198 131.19 61.0402 131.087 61.2469 130.89C61.4742 130.684 61.6396 130.033 61.7222 128.948L60.8025 128.649C60.7611 129.434 60.6785 129.909 60.5648 130.053C60.4615 130.198 60.3064 130.27 60.0998 130.27H58.932C58.6116 130.27 58.4566 130.095 58.4566 129.764V126.448H61.5776V125.498H56.9995C57.0615 124.981 57.1028 124.444 57.1235 123.865V123.246H60.7611V122.285H53.2378V123.246H56.121V123.865C56.1004 124.444 56.059 124.981 55.997 125.498H52.566V126.448H55.8213C55.6973 127.016 55.5216 127.533 55.3046 128.008C54.7982 129 53.8371 129.826 52.411 130.477L52.9587 131.355ZM72.4321 131.417L73.1038 130.622C72.2357 129.981 71.471 129.258 70.8302 128.452C71.533 127.275 71.936 125.88 72.0187 124.268H72.8351V123.308H69.5694C69.6728 122.884 69.7761 122.43 69.8588 121.954L68.877 121.789C68.5877 123.607 68.0296 125.054 67.2132 126.128L67.8126 126.872C67.9986 126.644 68.1846 126.407 68.3603 126.138C68.7014 126.965 69.1251 127.75 69.6315 128.483C69.0114 129.268 68.1846 129.919 67.1615 130.415V121.872H66.2005V127.76C65.7767 127.925 65.353 128.07 64.919 128.204V122.729H63.9579V128.246C63.9579 128.38 63.8649 128.483 63.6995 128.545L63.9889 129.372C64.7536 129.175 65.4977 128.948 66.2005 128.7V131.283H67.1615V130.498L67.6783 131.334C68.7117 130.777 69.5591 130.095 70.2308 129.289C70.8509 130.064 71.5846 130.777 72.4321 131.417ZM70.2102 127.605C69.6935 126.841 69.2594 126.004 68.9287 125.095C69.0527 124.826 69.1664 124.558 69.2697 124.268H71.0886C71.0162 125.539 70.7269 126.655 70.2102 127.605ZM77.3236 125.87V123.38C77.7473 122.998 78.0987 122.595 78.3777 122.171L77.5613 121.789C76.9826 122.585 76.0732 123.287 74.8434 123.886L75.1328 124.847C75.5668 124.62 75.9802 124.372 76.3729 124.113V125.87H77.3236ZM82.6872 125.766C83.0799 125.766 83.3692 125.694 83.5656 125.57C83.7723 125.436 83.9169 125.023 83.9893 124.32L83.1005 124.031C83.0695 124.465 82.9972 124.723 82.8938 124.816C82.8112 124.888 82.6872 124.93 82.5011 124.93H80.672C80.4343 124.93 80.3206 124.826 80.3206 124.62V124.268C81.5917 123.804 82.6975 123.256 83.6276 122.626L82.9972 121.975C82.2944 122.471 81.4057 122.925 80.3206 123.339V121.872H79.3595V123.669C78.8428 123.835 78.2951 123.989 77.7163 124.144L78.2434 124.919C78.6154 124.816 78.9875 124.702 79.3595 124.599V124.816C79.3595 125.446 79.7109 125.766 80.4136 125.766H82.6872ZM77.21 129.537V127.089H81.9534V129.403H82.9455V126.2H76.2282V129.537H77.21ZM75.4635 131.376C77.3856 131.21 78.6051 130.828 79.1218 130.25C79.5972 129.806 79.9176 128.896 80.0622 127.512L79.1115 127.43C79.0288 128.494 78.7601 129.248 78.3054 129.692C77.7887 130.146 76.7036 130.405 75.0707 130.487L75.4635 131.376ZM83.3692 131.469L83.9169 130.622C82.8318 130.105 81.6331 129.671 80.3103 129.32L79.8142 130.064C81.0337 130.405 82.2118 130.87 83.3692 131.469ZM94.1927 131.169C94.5751 131.169 94.8644 131.066 95.0608 130.87C95.2675 130.663 95.4018 130.012 95.4845 128.938L94.5751 128.649C94.5337 129.434 94.4717 129.888 94.3787 130.033C94.2961 130.177 94.172 130.25 94.0067 130.25H91.2164C90.8857 130.25 90.7204 130.105 90.7204 129.816V126.035L91.9812 125.653V129.155H92.9319V125.363L94.1927 124.992C94.1824 126.2 94.1617 126.903 94.1204 127.089C94.079 127.295 93.955 127.409 93.7587 127.409C93.6037 127.409 93.428 127.399 93.2213 127.388L93.5106 128.349H93.552C94.3787 128.349 94.8438 128.111 94.9575 127.657C95.0711 127.192 95.1331 125.88 95.1331 123.711L92.9319 124.392V121.82H91.9812V124.682L90.7204 125.064V122.874H89.7593V125.363L89.0359 125.58V126.541L89.7593 126.324V130.012C89.7593 130.777 90.1417 131.169 90.9167 131.169H94.1927ZM86.0803 130.167C87.1757 129.857 88.1988 129.485 89.1599 129.041V128.06C88.7879 128.235 88.4055 128.401 88.0231 128.545V125.436H89.0152V124.485H88.0231V121.882H87.062V124.485H85.9666V125.436H87.062V128.876C86.659 128.989 86.2456 129.093 85.8322 129.175L86.0803 130.167ZM106.597 131.004V130.043H104.417V125.994H106.277V125.043H104.417V121.83H103.435V130.043H102.133V124.02H101.141V130.043H100.025V131.004H106.597ZM97.2551 130.126C98.4332 129.878 99.539 129.568 100.572 129.196V128.163C100.149 128.318 99.725 128.452 99.291 128.576V125.374H100.479V124.413H99.291V121.861H98.2989V124.413H97.0898V125.374H98.2989V128.834C97.8648 128.927 97.4205 129.01 96.9864 129.072L97.2551 130.126ZM111.52 127.43C111.995 127.43 112.46 127.068 112.915 126.355L112.243 125.89C111.975 126.345 111.727 126.582 111.52 126.582C111.344 126.582 111.034 126.438 110.6 126.169C110.166 125.88 109.773 125.746 109.432 125.746C108.957 125.746 108.492 126.097 108.037 126.81L108.709 127.275C108.978 126.82 109.215 126.593 109.432 126.593C109.608 126.593 109.918 126.727 110.362 127.016C110.797 127.285 111.179 127.43 111.52 127.43Z" fill="#B4B6BA"/>
<path opacity="0.685309" d="M83.3954 105.999C117.253 105.999 144.699 94.3821 144.699 80.0514C144.699 65.7208 117.253 54.1035 83.3954 54.1035C49.5381 54.1035 22.0914 65.7208 22.0914 80.0514C22.0914 94.3821 49.5381 105.999 83.3954 105.999Z" fill="url(#paint0_linear_1913_3455)"/>
<path fill-rule="evenodd" clip-rule="evenodd" d="M94.5784 28.2906C104.165 37.8734 104.269 53.306 94.8111 62.7603C94.2969 63.2743 93.765 63.7601 93.2174 64.2176L77.5045 79.9227L60.147 62.5716L60.26 62.4589C50.7418 52.8712 50.6607 37.4897 60.0959 28.058C69.5537 18.6037 84.9921 18.7078 94.5784 28.2906Z" fill="#D8DADD"/>
<path fill-rule="evenodd" clip-rule="evenodd" d="M72.3278 80.636L77.5046 79.9227L77.3707 73.9395L72.3278 80.636Z" fill="#D8DADD"/>
<path fill-rule="evenodd" clip-rule="evenodd" d="M89.4016 29.0045C98.988 38.5873 99.0921 54.0199 89.6343 63.4742C89.1201 63.9882 88.5883 64.4739 88.0406 64.9314L72.3278 80.6366L54.9702 63.2854L55.0832 63.1728C45.5651 53.585 45.484 38.2036 54.9192 28.7719C64.377 19.3176 79.8153 19.4217 89.4016 29.0045Z" fill="url(#paint1_linear_1913_3455)"/>
<path d="M66.9988 48.4248C69.9038 51.3287 74.5897 51.3526 77.4652 48.4782C80.3406 45.6038 80.3167 40.9196 77.4117 38.0157C74.5068 35.1119 69.8208 35.088 66.9454 37.9623C64.07 40.8367 64.0939 45.5209 66.9988 48.4248Z" fill="white"/>
<path fill-rule="evenodd" clip-rule="evenodd" d="M108.16 54.5598C113.053 59.4512 113.047 67.3882 108.146 72.2875C107.881 72.5523 107.607 72.8029 107.325 73.0392L99.1777 81.1817L90.3177 72.325L90.3762 72.2665C85.5182 67.3722 85.5362 59.4616 90.4256 54.5741C95.3267 49.6748 103.267 49.6684 108.16 54.5598Z" fill="#D8DADD"/>
<path fill-rule="evenodd" clip-rule="evenodd" d="M96.5052 81.4225L99.1778 81.1812L98.9994 78.0068L96.5052 81.4225Z" fill="#D8DADD"/>
<path fill-rule="evenodd" clip-rule="evenodd" d="M105.487 54.801C110.381 59.6925 110.374 67.6294 105.473 72.5287C105.208 72.7935 104.934 73.0441 104.652 73.2804L96.5052 81.4229L87.6452 72.5662L87.7037 72.5077C82.8457 67.6134 82.8638 59.7028 87.7531 54.8153C92.6542 49.916 100.594 49.9096 105.487 54.801Z" fill="url(#paint2_linear_1913_3455)"/>
<path d="M93.9651 64.9975C95.4258 66.4576 97.7959 66.4557 99.2589 64.9932C100.722 63.5308 100.724 61.1615 99.2632 59.7014C97.8025 58.2413 95.4324 58.2432 93.9694 59.7057C92.5064 61.1681 92.5045 63.5374 93.9651 64.9975Z" fill="white"/>
<path fill-rule="evenodd" clip-rule="evenodd" d="M12.1503 18.3689L18.1982 23.7447L41.9738 16.5625L12.1503 18.3689Z" fill="#E4E6E9"/>
<path fill-rule="evenodd" clip-rule="evenodd" d="M21.4714 26.7148L41.9738 16.5625L32.7978 36.4375L21.4714 26.7148Z" fill="#E4E6E9"/>
<path fill-rule="evenodd" clip-rule="evenodd" d="M18.1982 23.7447L17.7117 32.0027L21.5559 26.6861L41.9738 16.5625L18.1982 23.7447Z" fill="#D7D8DA"/>
<path fill-rule="evenodd" clip-rule="evenodd" d="M17.7117 32.0022L24.5171 29.2281L21.4517 26.7119L17.7117 32.0022Z" fill="#DEE0E4"/>
<path fill-rule="evenodd" clip-rule="evenodd" d="M153.536 42.6599L147.488 48.0357L123.712 40.8535L153.536 42.6599Z" fill="#E4E6E9"/>
<path fill-rule="evenodd" clip-rule="evenodd" d="M144.215 51.0058L123.712 40.8535L132.888 60.7285L144.215 51.0058Z" fill="#E4E6E9"/>
<path fill-rule="evenodd" clip-rule="evenodd" d="M147.488 48.0357L147.974 56.2937L144.13 50.9771L123.712 40.8535L147.488 48.0357Z" fill="#D7D8DA"/>
<path fill-rule="evenodd" clip-rule="evenodd" d="M147.974 56.2932L141.169 53.5191L144.234 51.0029L147.974 56.2932Z" fill="#DEE0E4"/>
<defs>
<linearGradient id="paint0_linear_1913_3455" x1="85.9022" y1="105.999" x2="85.9022" y2="50.0218" gradientUnits="userSpaceOnUse">
<stop stop-color="#F3F4F6" stop-opacity="0"/>
<stop offset="1" stop-color="#E4E6E9"/>
</linearGradient>
<linearGradient id="paint1_linear_1913_3455" x1="54.8628" y1="28.8282" x2="81.8284" y2="55.8038" gradientUnits="userSpaceOnUse">
<stop stop-color="#F3F4F6"/>
<stop offset="1" stop-color="#E4E6E9"/>
</linearGradient>
<linearGradient id="paint2_linear_1913_3455" x1="90.9683" y1="51.7738" x2="102.778" y2="66.223" gradientUnits="userSpaceOnUse">
<stop stop-color="#F3F4F6"/>
<stop offset="1" stop-color="#E4E6E9"/>
</linearGradient>
</defs>
</svg>
`;

const DEFAULT_ADDRESS_BADGE_SVG = `
<svg width="28" height="14" viewBox="0 0 28 14" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M0 7C0 3.13401 3.13401 0 7 0H21C24.866 0 28 3.13401 28 7C28 10.866 24.866 14 21 14H0V7Z" fill="#222222"/>
</svg>
`;

/**
 * 地址管理页。
 */
export function AddressManagementScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    mode?: string | string[];
    orderId?: string | string[];
    selectionKey?: string | string[];
    selectedAddressId?: string | string[];
  }>();
  const { scaleSize } = useDesignScale();
  const { profile, loading } = useAccountProfile({ addressesOnly: true });
  const mode = Array.isArray(params.mode) ? params.mode[0] : params.mode;
  const selectionMode = mode === "select";
  const orderEditMode = mode === "order-edit";
  const targetOrderId = Array.isArray(params.orderId)
    ? params.orderId[0]
    : params.orderId;
  const safeBack = useSafeRouterBack(
    orderEditMode && targetOrderId
      ? `/order-detail?orderId=${encodeURIComponent(targetOrderId)}`
      : "/mine",
  );
  const selectionKey = Array.isArray(params.selectionKey)
    ? params.selectionKey[0]
    : params.selectionKey;
  const initialSelectedAddressId = Array.isArray(params.selectedAddressId)
    ? params.selectedAddressId[0]
    : params.selectedAddressId;
  const [selectedAddressId, setSelectedAddressId] = useState(
    initialSelectedAddressId,
  );
  const [submitConfirmVisible, setSubmitConfirmVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const addressCount = profile?.addresses.length ?? 0;
  const hasAddresses = addressCount > 0;

  useEffect(() => {
    if (!orderEditMode || selectedAddressId || !profile?.addresses.length) {
      return;
    }

    setSelectedAddressId(
      profile.addresses.find((address) => address.isDefault)?.id ??
        profile.addresses[0]?.id,
    );
  }, [orderEditMode, profile?.addresses, selectedAddressId]);

  const handleSelectAddress = async (addressId: string) => {
    const targetAddress = profile?.addresses.find(
      (address) => address.id === addressId,
    );

    if (!targetAddress) {
      return;
    }

    if (orderEditMode) {
      setSelectedAddressId(addressId);
      return;
    }

    if (selectionMode) {
      if (selectionKey) {
        setSelectedOrderAddressId(selectionKey, addressId);
      }
      safeBack();
      return;
    }
  };

  const handleSubmitOrderAddress = async () => {
    if (!targetOrderId) {
      showGlobalToast("订单信息已失效，请返回订单页重试");
      return;
    }

    const targetAddress = profile?.addresses.find(
      (address) => address.id === selectedAddressId,
    );

    if (!targetAddress) {
      showGlobalToast("请选择需要使用的收货地址");
      return;
    }

    try {
      setSubmitting(true);
      await updateOrderAddress(targetOrderId, {
        id: targetAddress.id,
        recipientName: targetAddress.recipientName,
        phone: targetAddress.phone,
        region: targetAddress.region,
        addressLine: targetAddress.addressLine,
        isDefault: targetAddress.isDefault,
      });
      setSubmitConfirmVisible(false);
      showGlobalToast("收货地址已修改");
      safeBack();
    } catch (error) {
      showGlobalToast(
        error instanceof Error ? error.message : "修改收货地址失败，请稍后重试",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateAddress = () => {
    const returnTo =
      orderEditMode && targetOrderId
        ? `/mine-addresses?mode=order-edit&orderId=${encodeURIComponent(targetOrderId)}&selectedAddressId=${encodeURIComponent(selectedAddressId ?? "")}`
        : undefined;

    router.push({
      pathname: "/mine-address-create",
      params: returnTo ? { returnTo } : undefined,
    });
  };

  const handleEditAddress = (addressId: string) => {
    const returnTo =
      orderEditMode && targetOrderId
        ? `/mine-addresses?mode=order-edit&orderId=${encodeURIComponent(targetOrderId)}&selectedAddressId=${encodeURIComponent(selectedAddressId ?? "")}`
        : undefined;

    router.push({
      pathname: "/mine-address-edit",
      params: {
        addressId,
        ...(returnTo ? { returnTo } : {}),
      },
    });
  };

  return (
    <>
      <MinePageShell
        title={orderEditMode ? "修改地址" : "收货地址"}
        titleFontSize={16}
        onBack={safeBack}
        bodyPaddingHorizontal={20}
        bodyPaddingTop={12}
        scrollable={hasAddresses || orderEditMode}
        backgroundColor="#F7F7F7"
        footerBottomMinimum={0}
        footerPaddingTop={8}
        footerBackgroundColor="#FFFFFF"
        footer={
          orderEditMode ? (
            <View style={{ flexDirection: "row", gap: scaleSize(14) }}>
              <Pressable
                accessibilityRole="button"
                onPress={handleCreateAddress}
                disabled={submitting}
                style={{
                  flex: 1,
                  height: scaleSize(50),
                  borderRadius: scaleSize(25),
                  borderWidth: 1,
                  borderColor: "#B8B8B8",
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: submitting ? 0.55 : 1,
                }}
              >
                <Text
                  style={{
                    color: "#222222",
                    fontSize: scaleSize(14),
                    fontWeight: "500",
                  }}
                >
                  新建地址
                </Text>
              </Pressable>
              <MinePrimaryButton
                label={submitting ? "提交中..." : "提交修改"}
                labelFontWeight="500"
                disabled={submitting || !selectedAddressId}
                onPress={() => setSubmitConfirmVisible(true)}
                style={{ flex: 1, height: scaleSize(50) }}
              />
            </View>
          ) : hasAddresses ? (
            <MinePrimaryButton
              label="新增收货地址"
              labelFontWeight="500"
              onPress={handleCreateAddress}
              style={{ height: scaleSize(50) }}
            />
          ) : undefined
        }
      >
        {orderEditMode ? (
          <View style={{ marginBottom: scaleSize(20) }}>
            <Text
              style={{
                color: "#222222",
                fontSize: scaleSize(14),
                fontWeight: "500",
              }}
            >
              发货前最多修改一次地址
            </Text>
            <Text
              style={{
                marginTop: scaleSize(10),
                color: "#8B8B8B",
                fontSize: scaleSize(12),
              }}
            >
              订单进入生产后，将无法自行修改地址
            </Text>
          </View>
        ) : null}
        {loading ? (
          <View
            style={{
              flex: 1,
              minHeight: scaleSize(420),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ActivityIndicator color="#222222" />
            <Text
              style={{
                marginTop: scaleSize(12),
                color: "#8A8A8A",
                fontSize: scaleSize(13),
              }}
            >
              正在加载收货地址...
            </Text>
          </View>
        ) : null}

        {!loading
          ? profile?.addresses.map((address) => (
              <MineCard
                key={address.id}
                style={{
                  marginBottom: scaleSize(12),
                  height: scaleSize(84),
                  borderRadius: scaleSize(16),
                  paddingHorizontal: scaleSize(16),
                  justifyContent: "center",
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  {orderEditMode ? (
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{
                        selected: selectedAddressId === address.id,
                      }}
                      hitSlop={8}
                      onPress={() => {
                        void handleSelectAddress(address.id);
                      }}
                      style={{
                        width: scaleSize(20),
                        marginRight: scaleSize(10),
                      }}
                    >
                      {selectedAddressId === address.id ? (
                        <MineCheckCircleIcon size={scaleSize(16)} />
                      ) : (
                        <MineCircleIcon size={scaleSize(16)} color="#D9D9D9" />
                      )}
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      if (selectionMode || orderEditMode) {
                        void handleSelectAddress(address.id);
                        return;
                      }

                      handleEditAddress(address.id);
                    }}
                    style={{ flex: 1, paddingRight: scaleSize(12) }}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        color: "#222222",
                        fontSize: scaleSize(12),
                        fontWeight: "400",
                      }}
                    >
                      {address.region}
                      {address.addressLine}
                    </Text>

                    <View
                      style={{
                        marginTop: scaleSize(8),
                        flexDirection: "row",
                        alignItems: "center",
                        flexWrap: "wrap",
                      }}
                    >
                      <Text
                        style={{
                          color: "#222222",
                          fontSize: scaleSize(12),
                          fontWeight: "500",
                        }}
                      >
                        {address.recipientName} {maskPhoneNumber(address.phone)}
                      </Text>

                      {address.isDefault ? (
                        <View
                          style={{
                            marginLeft: scaleSize(4),
                            width: scaleSize(28),
                            height: scaleSize(14),
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <SvgXml
                            xml={DEFAULT_ADDRESS_BADGE_SVG}
                            width={scaleSize(28)}
                            height={scaleSize(14)}
                            style={{ position: "absolute" }}
                          />
                          <Text
                            style={{
                              color: "#FFFFFF",
                              fontSize: scaleSize(10),
                              fontWeight: "400",
                            }}
                          >
                            默认
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => handleEditAddress(address.id)}
                    style={{
                      width: scaleSize(20),
                      height: scaleSize(20),
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <MineEditIcon size={scaleSize(20)} color="#222222" />
                  </Pressable>
                </View>
              </MineCard>
            ))
          : null}

        {!loading && !hasAddresses ? (
          <View
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SvgXml
              xml={ADDRESS_EMPTY_STATE_SVG}
              width={scaleSize(169)}
              height={scaleSize(159)}
            />
            <Pressable
              accessibilityRole="button"
              onPress={handleCreateAddress}
              style={{
                marginTop: scaleSize(46),
                width: scaleSize(129),
                height: scaleSize(35),
                borderRadius: 999,
                borderWidth: 1,
                borderColor: "#D2D2D2",
                backgroundColor: "#FFFFFF",
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: scaleSize(6),
                paddingHorizontal: scaleSize(16),
              }}
            >
              <Text
                style={{
                  // color: '#B4B6BA',
                  fontSize: scaleSize(14),
                  fontWeight: "400",
                }}
              >
                +添加地址
              </Text>
            </Pressable>
          </View>
        ) : null}
      </MinePageShell>

      <ConfirmDialogModal
        visible={submitConfirmVisible}
        title="确认修改地址？"
        message="订单进入生产后，将无法自行修改地址，请确认收货信息无误。"
        cancelLabel="取消"
        confirmLabel="确认提交"
        loading={submitting}
        loadingLabel="提交中..."
        dismissible={!submitting}
        onCancel={() => setSubmitConfirmVisible(false)}
        onConfirm={() => {
          void handleSubmitOrderAddress();
        }}
      />
    </>
  );
}
