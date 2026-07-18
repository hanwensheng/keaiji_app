import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Image, Text, View } from "react-native";
import { exitApp } from "keaiji-exit-app";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { PrivacyConsentModal } from "@/components/onboarding/privacy-consent-modal";

import { prefetchCatalogSelectionAssets } from "@/features/catalog/effect-model-prefetch";
import { preloadDeviceRecognitionGif } from "@/features/home-entry-animation/recognition-gif";
import { useDesignScale } from "@/hooks/use-design-scale";

const PRIVACY_ACCEPTED_KEY = "launch_gate_privacy_accepted";

const LAUNCH_BRAND_TEXT = "壳爱记";

function LaunchBackground({
  width,
  height,
}: {
  width: number;
  height: number;
}) {
  return (
    <Svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      pointerEvents="none"
      preserveAspectRatio="none"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
      }}>
      <Defs>
        <LinearGradient id="launchBackground" x1="0" y1={height} x2="0" y2="0" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#FFFDE5" />
          <Stop offset="0.2143" stopColor="#FFFDE5" />
          <Stop offset="0.6791" stopColor="#FFFFFF" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width={width} height={height} fill="url(#launchBackground)" />
    </Svg>
  );
}

export function LaunchScreen() {
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const acceptingRef = useRef(false);

  const { scaleSize, width, height } = useDesignScale();

  useEffect(() => {
    let active = true;
    // Fixed selection media starts warming at launch without delaying privacy or the first route.
    void preloadDeviceRecognitionGif();
    void prefetchCatalogSelectionAssets('normal');
    AsyncStorage.getItem(PRIVACY_ACCEPTED_KEY).then((value) => {
      if (!active) return;
      if (value === "true") {
        setPrivacyAccepted(true);
      } else {
        setModalVisible(true);
      }
      setChecked(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (checked && privacyAccepted) {
      router.replace("/home");
    }
  }, [checked, privacyAccepted, router]);

  const handleAccept = useCallback(async () => {
    if (acceptingRef.current) return;
    acceptingRef.current = true;
    setModalVisible(false);
    try {
      await AsyncStorage.setItem(PRIVACY_ACCEPTED_KEY, "true");
      setPrivacyAccepted(true);
    } catch {
      acceptingRef.current = false;
      setModalVisible(true);
    }
  }, []);

  const handleReject = useCallback(() => {
    exitApp();
  }, []);

  // Re-show the modal when returning from a legal page (if still not accepted)
  useFocusEffect(
    useCallback(() => {
      if (checked && !privacyAccepted) {
        setModalVisible(true);
      }
    }, [checked, privacyAccepted]),
  );

  const openLegalRoute = useCallback(
    (route: "/service-agreement" | "/privacy-policy") => {
      setModalVisible(false);
      requestAnimationFrame(() => {
        router.push(route);
      });
    },
    [router],
  );

  const handleOpenAgreement = useCallback(() => {
    openLegalRoute("/service-agreement");
  }, [openLegalRoute]);

  const handleOpenPrivacy = useCallback(() => {
    openLegalRoute("/privacy-policy");
  }, [openLegalRoute]);

  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#FFFDE5",
      }}
    >
      <LaunchBackground width={width} height={height} />
      <Image
        source={require("@/assets/desktop-icons/keaiji-logo-256.png")}
        resizeMode="contain"
        style={{
          width: scaleSize(110),
          height: scaleSize(109),
        }}
      />
      <Text
        style={{
          marginTop: scaleSize(20),
          color: "#000000",
          fontSize: scaleSize(16),
          fontWeight: "400",
        }}
      >
        {LAUNCH_BRAND_TEXT}
      </Text>

      <PrivacyConsentModal
        visible={modalVisible}
        onReject={handleReject}
        onAccept={handleAccept}
        onOpenAgreement={handleOpenAgreement}
        onOpenPrivacy={handleOpenPrivacy}
      />
    </View>
  );
}
