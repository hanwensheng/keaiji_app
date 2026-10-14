import { DIY_CANVAS_HEIGHT, DIY_CANVAS_WIDTH } from '../document/constants';
import type { DiyCraftMode, DiySceneKey } from '../document/types';
import type { ExportLayerMode } from '../export/snapshot';
import { CASE_3D_DEFAULT_RENDER_QUALITY, CASE_3D_TEXTURE_MAX_SIDE_BY_QUALITY } from '@/features/case-3d/config';
import type { Case3dRenderQuality } from '@/features/case-3d/types';

/** 编辑器总览与精调均生成当前场景所需的透明纹理。
 * composite 仅供模型失败/无模型时的平面降级，不查询线稿像素、不写草稿或订单字段。 */
export function buildPreviewExportPlan(craftMode: DiyCraftMode, activeScene?: DiySceneKey,
  renderQuality: Case3dRenderQuality = CASE_3D_DEFAULT_RENDER_QUALITY) {
  const layers: ExportLayerMode[] = craftMode === 'dual'
    ? activeScene === 'background' ? ['composite', 'background'] : ['composite', 'background', 'foreground']
    : ['composite', 'foreground'];
  const maxSide = CASE_3D_TEXTURE_MAX_SIDE_BY_QUALITY[renderQuality];
  const ratio = maxSide / Math.max(DIY_CANVAS_WIDTH, DIY_CANVAS_HEIGHT);
  return {
    layers,
    pixelSize: { width: Math.max(1, Math.floor(DIY_CANVAS_WIDTH * ratio)), height: Math.max(1, Math.floor(DIY_CANVAS_HEIGHT * ratio)) },
  };
}
