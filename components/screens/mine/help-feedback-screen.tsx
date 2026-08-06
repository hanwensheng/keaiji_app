import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { Text, TextInput } from "react-native";

import { unwrapApiResult } from "@/api";
import { userFeedbackApi } from "@/api/modules";
import { MineCard, MinePageShell, MinePrimaryButton } from "@/components/mine";
import { AlignedTextInput } from "@/components/ui/aligned-text-input";
import { loadAccountProfile } from "@/features/account";
import {
  callServicePhone,
  DEFAULT_SERVICE_PHONE,
  loadGeneralSetting,
} from "@/features/general-setting";
import { useDesignScale } from "@/hooks/use-design-scale";
import { useTransientToast } from "@/hooks/use-transient-toast";

const MAX_FEEDBACK_LENGTH = 100;

/**
 * 帮助与反馈页。
 */
export function HelpFeedbackScreen() {
  const router = useRouter();
  const { scaleSize } = useDesignScale();
  const { showToast } = useTransientToast();
  const [content, setContent] = useState("");
  const [contact, setContact] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [servicePhone, setServicePhone] = useState(DEFAULT_SERVICE_PHONE);
  const [serviceWechat, setServiceWechat] = useState("");

  useEffect(() => {
    let cancelled = false;

    const hydrateGeneralSetting = async () => {
      try {
        const setting = await loadGeneralSetting();

        if (cancelled) {
          return;
        }

        if (setting.servicePhone) {
          setServicePhone(setting.servicePhone);
        }

        if (setting.serviceWechat) {
          setServiceWechat(setting.serviceWechat);
        }
      } catch {
        // 保留默认文案，不阻断反馈提交流程。
      }
    };

    void hydrateGeneralSetting();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async () => {
    const normalizedContent = content.trim();

    if (!normalizedContent || submitting) {
      return;
    }

    try {
      setSubmitting(true);
      const profile = await loadAccountProfile();
      const numericUserId = Number(profile.userId);
      const normalizedContact =
        contact.trim() || profile.phone || "未留联系方式";

      const result = await userFeedbackApi.save({
        feedback: normalizedContent,
        contact: normalizedContact,
        userId:
          Number.isFinite(numericUserId) && numericUserId > 0
            ? numericUserId
            : undefined,
      });

      unwrapApiResult(result, {
        allowEmpty: true,
        fallbackMessage: "提交反馈失败，请稍后重试。",
      });

      showToast("反馈已提交，感谢您的建议");
      setContent("");
      setContact("");
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "提交失败，请稍后重试",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCallServicePhone = () => {
    void callServicePhone(servicePhone).catch((error) => {
      showToast(
        error instanceof Error ? error.message : "暂时无法拨打客服电话",
      );
    });
  };

  return (
    <>
      <MinePageShell
        title="帮助与反馈"
        onBack={() => router.back()}
        footerBottomMinimum={30}
        footer={
          <MinePrimaryButton
            label={submitting ? "提交中..." : "提交"}
            onPress={() => void handleSubmit()}
            disabled={!content.trim() || submitting}
          />
        }
      >
        <Text
          style={{
            color: "#222222",
            fontSize: scaleSize(14),
            fontWeight: "700",
            marginBottom: scaleSize(14),
          }}
        >
          您所说的每一句话，我们都会认真聆听
        </Text>

        <MineCard>
          <TextInput
            maxLength={MAX_FEEDBACK_LENGTH}
            multiline
            onChangeText={setContent}
            placeholder="分享您的反馈或建议，这将帮助我们做的更好"
            placeholderTextColor="#C2C2C2"
            style={{
              minHeight: scaleSize(170),
              paddingTop: scaleSize(18),
              paddingBottom: scaleSize(18),
              color: "#222222",
              fontSize: scaleSize(13),
              textAlignVertical: "top",
            }}
            value={content}
          />

          <Text
            style={{
              marginBottom: scaleSize(12),
              alignSelf: "flex-end",
              color: "#BBBBBB",
              fontSize: scaleSize(12),
            }}
          >
            {content.length} / {MAX_FEEDBACK_LENGTH}
          </Text>
        </MineCard>

        <MineCard
          style={{
            marginTop: scaleSize(16),
          }}
        >
          <AlignedTextInput
            maxLength={30}
            onChangeText={setContact}
            placeholder="留下您的邮箱或电话以获得回复（选填）"
            placeholderTextColor="#C2C2C2"
            style={{
              height: scaleSize(58),
              color: "#222222",
              fontSize: scaleSize(13),
            }}
            value={contact}
          />
        </MineCard>

        <Text
          style={{
            marginTop: scaleSize(18),
            color: "#A4A4A4",
            fontSize: scaleSize(12),
          }}
        >
          如有需要，可拨打客服热线
          <Text
            accessibilityRole="link"
            onPress={handleCallServicePhone}
            style={{ color: "#666666", textDecorationLine: "underline" }}
          >
            {" "}
            {servicePhone}
          </Text>
          {/* {serviceWechat ? <Text style={{ color: '#A4A4A4' }}>{`\n客服微信：${serviceWechat}`}</Text> : null} */}
        </Text>
      </MinePageShell>
    </>
  );
}
