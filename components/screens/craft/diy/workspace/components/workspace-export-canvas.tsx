import { View } from 'react-native';
import { DiyEditorCanvas } from '@/components/diy-canvas/canvas';
import { DIY_CANVAS_HEIGHT, DIY_CANVAS_WIDTH } from '@/features/diy/document/constants';
import { shouldShowDiyRingLayer } from '@/features/diy/document/queries';
import type { DiyDraft } from '@/features/diy/document/types';
import { FACTORY_BLEED_EXPORT_PX } from '@/features/factory-composite/constants';
import { FACTORY_EXPORT_BLEED_ENABLED, isFullBleedCoverImageElement } from '../export/use-diy-export';
import { DIY_CANVAS_FRAME_TOP } from '../index.logic';
import type { useDiyWorkspaceLogic } from '../index.logic';

type Props = Pick<ReturnType<typeof useDiyWorkspaceLogic>, 'exportCanvasMounted' | 'exportDraftSnapshot' | 'exportCanvasSize' | 'scaleSize' | 'canvasDisplayScale' | 'canvasRenderHeight' | 'insets' | 'scaleEditorSize' | 'exportTextureAtlasRef' | 'exportLayerMode' | 'exportCanvasRef' | 'exportAssetUriMap' | 'exportCraftMode' | 'exportPreviewScene' | 'exportRenderId' | 'onExportRenderReadyChange'>;

/** 仅承载离屏截图视图，始终放在精调裁剪容器之外。
 * 保留原 refs、快照、像素尺寸与挂载门禁，不管理保存/提交事务。
 */
export function WorkspaceExportCanvas({ exportCanvasMounted, exportDraftSnapshot, exportCanvasSize, scaleSize, canvasDisplayScale, canvasRenderHeight, insets, scaleEditorSize, exportTextureAtlasRef, exportLayerMode, exportCanvasRef, exportAssetUriMap, exportCraftMode, exportPreviewScene, exportRenderId, onExportRenderReadyChange }: Props) {

    if (!exportCanvasMounted || !exportDraftSnapshot) {
      return null;
    }

    // 高分辨率工厂图导出:画布 = 线稿区(出血禁用时)或线稿区 + 四周出血。
    // 元素坐标系与线稿区对齐(编辑画布"线稿铺满"的所见即所得),出血偏移作为
    // 元素渲染原点;铺满画布的 cover 背景图向外扩出血逻辑量覆盖出血带。
    // 出血禁用时 exportBleedPx=0,全部几何退化为"导出图=所见即所得"。
    const exportBleedPx =
      exportCanvasSize && FACTORY_EXPORT_BLEED_ENABLED
        ? FACTORY_BLEED_EXPORT_PX
        : 0;
    const exportContentWidth = exportCanvasSize
      ? exportCanvasSize.width - exportBleedPx * 2
      : undefined;
    const exportContentHeight = exportCanvasSize
      ? exportCanvasSize.height - exportBleedPx * 2
      : undefined;
    // displayScale 与内容区对齐，保证 scaleCanvasValue 系计算与元素渲染同一坐标系。
    const exportDisplayScale = exportContentWidth
      ? exportContentWidth / scaleSize(DIY_CANVAS_WIDTH)
      : canvasDisplayScale;
    // 出血换算回逻辑坐标,用于满幅背景元素外扩(transform 是逻辑单位)。
    const bleedLogicX = exportContentWidth
      ? (exportBleedPx * DIY_CANVAS_WIDTH) / exportContentWidth
      : 0;
    const bleedLogicY = exportContentHeight
      ? (exportBleedPx * DIY_CANVAS_HEIGHT) / exportContentHeight
      : 0;
    const expandExportScene = (
      scene: DiyDraft["scenes"][keyof DiyDraft["scenes"]],
    ) => {
      if (bleedLogicX <= 0 || bleedLogicY <= 0) {
        return scene;
      }

      return {
        ...scene,
        elements: scene.elements.map((element) => {
          if (!isFullBleedCoverImageElement(element)) {
            return element;
          }

          const transform = element.transform;

          return {
            ...element,
            transform: {
              ...transform,
              x: transform.x - bleedLogicX,
              y: transform.y - bleedLogicY,
              width: transform.width + bleedLogicX * 2,
              height: transform.height + bleedLogicY * 2,
            },
          };
        }),
      };
    };

    return (
      <View
        collapsable={false}
        pointerEvents="none"
        style={{
          position: "absolute",
          left: -canvasRenderHeight - scaleSize(240),
          top: insets.top + scaleEditorSize(DIY_CANVAS_FRAME_TOP),
        }}
      >
        <View
          ref={exportTextureAtlasRef}
          collapsable={false}
          renderToHardwareTextureAndroid
          needsOffscreenAlphaCompositing
          style={{
            width: canvasRenderHeight,
            height: canvasRenderHeight,
            backgroundColor: "rgba(0,0,0,0)",
            overflow: "hidden",
            alignItems: "flex-start",
            justifyContent: "flex-start",
          }}
        >
          <DiyEditorCanvas
            key={exportRenderId}
            ref={exportCanvasRef}
            backgroundScene={expandExportScene(
              exportDraftSnapshot.scenes.background,
            )}
            foregroundScene={expandExportScene(
              exportDraftSnapshot.scenes.foreground,
            )}
            selectedElement={undefined}
            assetUriMap={exportAssetUriMap}
            onPressElement={() => {}}
            onPressEmpty={() => {}}
            onBeginGesture={() => {}}
            onUpdateTransform={() => {}}
            onFinishGesture={() => {}}
            viewportScale={1}
            displayScale={exportDisplayScale}
            renderWidth={exportCanvasSize?.width}
            renderHeight={exportCanvasSize?.height}
            renderContentWidth={exportContentWidth}
            renderContentHeight={exportContentHeight}
            renderContentOffsetX={exportBleedPx}
            renderContentOffsetY={exportBleedPx}
            interactiveSceneKey={undefined}
            showBackgroundLayer={
              exportLayerMode === "background" ||
              (exportLayerMode === "composite" && exportCraftMode === "dual")
            }
            showForegroundLayer={
              exportLayerMode === "foreground" ||
              // 印刷组合始终含双层；编辑器总览/精调的临时背景预览显式排除前景。
              (exportLayerMode === "composite" && exportPreviewScene !== "background")
            }
            showRingLayer={exportLayerMode === 'composite' && shouldShowDiyRingLayer(exportDraftSnapshot)}
            ringAboveForeground={exportCraftMode === 'single'}
            caseRingImageUri={exportDraftSnapshot.product.caseRingImageUri}
            backgroundLayerOpacity={1}
            showCaseOverlay={exportLayerMode === "composite"}
            caseBaseImageUri={exportDraftSnapshot.product.caseBaseImageUri}
            caseBackImageUri={exportDraftSnapshot.product.caseBackImageUri}
            // 成品图包含款式磁环；独立印刷纹理保持纯设计内容。
            caseMaskImageUri={exportDraftSnapshot.product.caseMaskImageUri}
            transparentBackground={exportLayerMode !== "composite"}
            // 成品透明图与可见画布共用 SVG 的文字基线、描边与变换顺序。
            // 透明模式仍读取快照原图，不消费编辑态的低清/翻转预览或模板遮罩。
            transparentExportRenderer="svg"
            ignoreElementOpacity
            onRenderReadyChange={(ready) => {
              onExportRenderReadyChange(exportRenderId, ready);
            }}
          />
        </View>
      </View>
    );
}
