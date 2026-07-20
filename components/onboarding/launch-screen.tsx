import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { exitApp } from "keaiji-exit-app";

import { PrivacyConsentModal } from "@/components/onboarding/privacy-consent-modal";
import { BrandLogo } from "@/components/ui/brand-logo";
import { preloadPhoneCaseViewerBundle } from "@/components/phone-case/phone-case-model-viewer";

import { prefetchCatalogSelectionAssets } from "@/features/catalog/effect-model-prefetch";
import { preloadDeviceRecognitionGif } from "@/features/home-entry-animation/recognition-gif";
import { useDesignScale } from "@/hooks/use-design-scale";

const PRIVACY_ACCEPTED_KEY = "launch_gate_privacy_accepted";

const LAUNCH_BRAND_TEXT = "壳爱记";

export function LaunchScreen() {
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const acceptingRef = useRef(false);

  const { scaleSize } = useDesignScale();

  useEffect(() => {
    let active = true;
    // Fixed selection media starts warming at launch without delaying privacy or the first route.
    void preloadDeviceRecognitionGif();
    void preloadPhoneCaseViewerBundle();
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
        backgroundColor: "#FFFFFF",
      }}
    >
      <BrandLogo size={scaleSize(80)} />
      <Text
        style={{
          marginTop: scaleSize(16),
          color: "#000000",
          fontSize: scaleSize(14),
          letterSpacing: scaleSize(2),
          fontFamily: "PingFang SC",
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
