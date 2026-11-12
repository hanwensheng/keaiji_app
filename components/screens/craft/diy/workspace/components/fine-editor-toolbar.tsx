import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { DiyBringToFrontIcon, DiyFineEditorConfirmIcon, DiyFineEditorDeleteIcon, DiyTextColorIcon, DiyTextIcon } from '@/components/diy-editor/diy-editor-icons';
import { FINE_EDITOR_IMAGE_ICON, FINE_EDITOR_LAYERS_ICON } from '../index.logic';
import type { useDiyWorkspaceLogic } from '../index.logic';

type Props = Pick<ReturnType<typeof useDiyWorkspaceLogic>, 'scaleSize' | 'fineEditorConfirming' | 'handlePressTool' | 'fineEditorTopBarActions' | 'selectedElement' | 'activeFineEditorTool' | 'isCuttingOut' | 'selectedImageElement' | 'handleSelectFineEditorRulerMode' | 'setActiveFineEditorTool' | 'handleCutoutSelectedImage' | 'handleOpenImageOutline' | 'handleDeleteSelected' | 'hasEditorLayers' | 'handleConfirmFineEditor'>;

// 统一管理精调工具的顺序、文案与入口显隐；隐藏入口不移除对应能力。
const FINE_EDITOR_TOOL_CONFIG = [
  { key: "scale", label: "缩放", visible: true },
  { key: "rotate", label: "旋转", visible: true },
  { key: "cutout", label: "抠图", visible: false },
  { key: "outline", label: "描边", visible: true },
  { key: "text", label: "文字", visible: true },
] as const;

const VISIBLE_FINE_EDITOR_TOOLS = FINE_EDITOR_TOOL_CONFIG.filter((item): boolean => item.visible);

/** 精调底部工具区：保留原布局与禁用规则，只转发现有操作，不持有领域状态。
 * 文字专用动作与图片专用动作由页面操作 Hook 提供，避免组件复制业务命令。
 */
export function FineEditorToolbar({ scaleSize, fineEditorConfirming, handlePressTool, fineEditorTopBarActions, selectedElement, activeFineEditorTool, isCuttingOut, selectedImageElement, handleSelectFineEditorRulerMode, setActiveFineEditorTool, handleCutoutSelectedImage, handleOpenImageOutline, handleDeleteSelected, hasEditorLayers, handleConfirmFineEditor }: Props) {
  return (
      <View style={{ height: scaleSize(172), position: "relative" }}>
        <Pressable
          disabled={fineEditorConfirming}
          onPress={() => handlePressTool("image")}
          style={{
            position: "absolute",
            left: scaleSize(20),
            top: scaleSize(26),
            width: scaleSize(24),
            height: scaleSize(36),
          }}
        >
          <Image
            source={FINE_EDITOR_IMAGE_ICON}
            resizeMode="contain"
            style={{ width: "100%", height: "100%" }}
          />
        </Pressable>

        <View
          style={{
            position: "absolute",
            left: scaleSize(65),
            top: scaleSize(16),
            width: scaleSize(245),
            height: scaleSize(56),
            borderRadius: scaleSize(28),
            borderWidth: 0.5,
            borderColor: "rgba(34,34,34,0.1)",
            overflow: "hidden",
          }}
        >
          <ScrollView
            horizontal
            bounces={false}
            // scrollEnabled={!fineEditorConfirming}
            scrollEnabled={false}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
              flexGrow: 1,
              height: "100%",
              // paddingHorizontal: scaleSize(8),
              alignItems: "center",
              gap: scaleSize(4),
              justifyContent: "center",
            }}
          >
            {fineEditorTopBarActions.map((item) => (
              <Pressable
                key={item.key}
                disabled={!selectedElement || fineEditorConfirming}
                onPress={item.onPress}
                style={{
                  // width: scaleSize(57),
                  // height: scaleSize(42),
                  alignItems: "center",
                  justifyContent: "flex-start",
                  opacity: selectedElement ? 1 : 0.35,
                }}
              >
                {item.key === "front" ? (
                  <View
                    style={{
                      marginTop: scaleSize(4),
                      width: scaleSize(16),
                      height: scaleSize(16),
                    }}
                  >
                    <DiyBringToFrontIcon
                      size={scaleSize(16)}
                      color="rgba(28,28,30,0.7)"
                    />
                  </View>
                ) : item.key === "font" ? (
                  <View style={{ marginTop: scaleSize(4), width: scaleSize(16), height: scaleSize(16) }}>
                    <DiyTextIcon size={scaleSize(16)} color="rgba(28,28,30,0.7)" />
                  </View>
                ) : item.key === "color" ? (
                  <View style={{ marginTop: scaleSize(4), width: scaleSize(16), height: scaleSize(16) }}>
                    <DiyTextColorIcon size={scaleSize(16)} color="rgba(28,28,30,0.7)" />
                  </View>
                ) : (
                  <Image
                    source={item.icon!}
                    resizeMode="contain"
                    style={{
                      marginTop: scaleSize(4),
                      width: scaleSize(16),
                      height: scaleSize(16),
                    }}
                  />
                )}
                <Text
                  style={{
                    marginTop: scaleSize(4),
                    width: scaleSize(57),
                    color: "rgba(28,28,30,0.7)",
                    fontSize: scaleSize(12),
                    textAlign: "center",
                  }}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        <Pressable
          disabled={fineEditorConfirming}
          onPress={() => handlePressTool("layers")}
          style={{
            position: "absolute",
            left: scaleSize(331),
            top: scaleSize(26),
            width: scaleSize(24),
            height: scaleSize(36),
          }}
        >
          <Image
            source={FINE_EDITOR_LAYERS_ICON}
            resizeMode="contain"
            style={{ width: "100%", height: "100%" }}
          />
        </Pressable>

        <ScrollView
          horizontal
          bounces={false}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            gap: scaleSize(17),
            paddingHorizontal: scaleSize(4),
          }}
          style={{
            position: "absolute",
            left: scaleSize(84),
            right: scaleSize(84),
            top: scaleSize(96),
            height: scaleSize(34),
          }}
        >
          {VISIBLE_FINE_EDITOR_TOOLS.map((item) => {
            const isRulerMode = item.key === "scale" || item.key === "rotate";
            const active = activeFineEditorTool === item.key;
            const enabled =
              (isRulerMode &&
                !fineEditorConfirming &&
                !isCuttingOut) ||
              (item.key === "cutout" &&
                selectedElement?.type === "image" &&
                !fineEditorConfirming &&
                !isCuttingOut) ||
              (item.key === "outline" &&
                Boolean(selectedImageElement || selectedElement?.type === "text") &&
                !fineEditorConfirming &&
                !isCuttingOut) ||
              (item.key === "text" && !fineEditorConfirming && !isCuttingOut);

            return (
              <Pressable
                key={item.key}
                disabled={!enabled}
                onPress={() => {
                  if (item.key === "scale" || item.key === "rotate") {
                    handleSelectFineEditorRulerMode(item.key);
                    return;
                  }

                  if (item.key === "cutout") {
                    setActiveFineEditorTool("cutout");
                    void handleCutoutSelectedImage();
                    return;
                  }

                  if (item.key === "outline") {
                    setActiveFineEditorTool("outline");
                    handleOpenImageOutline();
                    return;
                  }

                  if (item.key === "text") {
                    setActiveFineEditorTool("text");
                    handlePressTool("text");
                  }
                }}
                style={{
                  width: scaleSize(32),
                  height: scaleSize(30),
                  position: "relative",
                  alignItems: "center",
                  opacity: enabled ? 1 : 0.35,
                }}
              >
                <Text
                  style={{
                    width: scaleSize(32),
                    color: active ? "#1C1C1E" : "rgba(28,28,30,0.5)",
                    fontSize: scaleSize(14),
                    textAlign: "center",
                  }}
                >
                  {item.label}
                </Text>
                {active ? (
                  <View
                    style={{
                      position: "absolute",
                      left: 0,
                      bottom: 0,
                      width: scaleSize(32),
                      height: scaleSize(2),
                      backgroundColor: "#1C1C1E",
                    }}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>

        <Pressable
          disabled={!selectedElement || fineEditorConfirming}
          onPress={handleDeleteSelected}
          style={{
            position: "absolute",
            left: scaleSize(20),
            top: scaleSize(88),
            width: scaleSize(50),
            height: scaleSize(50),
            borderRadius: scaleSize(25),
            backgroundColor: "#1C1C1E",
            alignItems: "center",
            justifyContent: "center",
            opacity: selectedElement && !fineEditorConfirming ? 1 : 0.32,
          }}
        >
          <DiyFineEditorDeleteIcon size={scaleSize(24)} />
        </Pressable>
        <Pressable
          disabled={!hasEditorLayers || fineEditorConfirming}
          accessibilityRole="button"
          accessibilityLabel="完成当前场景编辑"
          onPress={() => void handleConfirmFineEditor()}
          style={{
            position: "absolute",
            right: scaleSize(20),
            top: scaleSize(88),
            width: scaleSize(50),
            height: scaleSize(50),
            borderRadius: scaleSize(25),
            backgroundColor: "#1C1C1E",
            alignItems: "center",
            justifyContent: "center",
            opacity: hasEditorLayers && !fineEditorConfirming ? 1 : 0.32,
          }}
        >
          {fineEditorConfirming ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <DiyFineEditorConfirmIcon size={scaleSize(25)} />
          )}
        </Pressable>
      </View>
  );
}
