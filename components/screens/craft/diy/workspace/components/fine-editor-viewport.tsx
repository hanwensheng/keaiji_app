import { View } from 'react-native';
import type { FineEditorViewportProps } from '../index.type';

/** 只裁剪可视编辑区；隐藏导出画布不得传入 children。 */
export function FineEditorViewport({ contentWidth, setEditorViewportHeight, children }: FineEditorViewportProps) {
  return (
<View
        onLayout={(event) => {
          setEditorViewportHeight(event.nativeEvent.layout.height);
        }}
        style={{
          flex: 1,
          width: contentWidth,
          alignSelf: "center",
          position: "relative",
          zIndex: 1,
          justifyContent: "center",
          // 精调素材可移出手机壳轮廓，但只能显示在 header 与底部工具区之间。
          overflow: "hidden",
        }}
      >
    {children}
  </View>
  );
}
