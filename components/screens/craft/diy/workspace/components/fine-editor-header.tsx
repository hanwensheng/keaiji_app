import { Image, Pressable, Text, View } from 'react-native';
import { DiyBackIcon } from '@/components/diy-editor/diy-editor-icons';
import type { FineEditorHeaderProps } from '../index.type';

const FINE_EDITOR_360_ICON = require('@/assets/images/ui/diy-editor/view-360.png');

/** 精调顶部栏仅绑定原有状态和事件，保留标题、禁用态、间距与点击防重。 */
export function FineEditorHeader({ insets, scaleSize, draft, isDualMode, fineEditorConfirming, previewing, hasPreviewBackground, handleConfirmFineEditor, handleOpenPreview }: FineEditorHeaderProps) {
  return (
<View
        pointerEvents="box-none"
        style={{
          paddingTop: insets.top,
          height: insets.top + scaleSize(52),
          justifyContent: "center",
          position: "relative",
          zIndex: 100,
          elevation: 100,
        }}
      >
        <Pressable
          accessibilityRole="button"
          disabled={fineEditorConfirming}
          hitSlop={12}
          onPress={() => {
            if (fineEditorConfirming) {
              return;
            }
            void handleConfirmFineEditor();
          }}
          style={{
            position: "absolute",
            left: scaleSize(14),
            top: insets.top + scaleSize(14),
            width: scaleSize(24),
            height: scaleSize(24),
            alignItems: "center",
            justifyContent: "center",
            zIndex: 101,
            elevation: 101,
          }}
        >
          <DiyBackIcon size={scaleSize(24)} />
        </Pressable>
        <Text
          style={{
            color: "#15171E",
            fontSize: scaleSize(16),
            fontWeight: "500",
            textAlign: "center",
          }}
        >
          {isDualMode
            ? `编辑-${draft.activeScene === "background" ? "背景图" : "前景图"}`
            : "编辑"}
        </Text>
        {draft.product.caseModelGlbUri?.trim() ? <Pressable
          accessibilityRole="button"
          accessibilityLabel="360°View"
          accessibilityState={{
            disabled:
              fineEditorConfirming || previewing || !hasPreviewBackground,
          }}
          disabled={fineEditorConfirming || previewing || !hasPreviewBackground}
          onPress={handleOpenPreview}
          hitSlop={10}
          style={{
            position: "absolute",
            right: scaleSize(12),
            top: insets.top + scaleSize(10),
            width: scaleSize(32),
            height: scaleSize(32),
            alignItems: "center",
            justifyContent: "center",
            opacity:
              fineEditorConfirming || previewing || !hasPreviewBackground
                ? 0.45
                : 1,
            zIndex: 101,
            elevation: 101,
          }}
        >
          <Image
            source={FINE_EDITOR_360_ICON}
            style={{ width: scaleSize(24), height: scaleSize(24) }}
          />
        </Pressable> : null}
      </View>
  );
}
