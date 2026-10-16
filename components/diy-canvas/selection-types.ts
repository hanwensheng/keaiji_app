import type { DiyElement } from '@/features/diy/document/types';

export type DiyCanvasSelectionOverlayProps = {
  /** 当前选中的元素。 */
  element: DiyElement;
  /** 元素绘制缩放系数。 */
  renderScale: number;
  /** 手势位移换算缩放系数。 */
  gestureScale: number;
  /** 选中框相对交互承载区的水平原点。 */
  offsetX?: number;
  /** 选中框相对交互承载区的垂直原点。 */
  offsetY?: number;
  /** 主体按图层顺序命中，手柄单独置于所有图层之上。 */
  bodyZIndex?: number;
  controlsZIndex?: number;
  /** 是否禁用拖拽。 */
  disabled?: boolean;
  /** 无选中时是否整体隐藏（节点保持挂载以保留 RNGH 热态，仅不参与点击/不显示）。 */
  hidden?: boolean;
  /** 手势开始时触发。 */
  onBeginGesture: () => void;
  /** 手势更新时触发。 */
  onUpdateTransform: (patch: Partial<DiyElement['transform']>) => void;
  /** 手势结束时触发。 */
  onFinishGesture: () => void;
  /** 双击当前选中对象时触发。 */
  onDoubleTap?: () => void;
  /** 单击当前选中文字时触发。 */
  onPressSelectedText?: () => void;
  /** 删除当前元素。 */
  onDelete?: () => void;
  /** 缩放/旋转控制点开始操作时同步底部工具模式。 */
  onSelectTransformMode?: (mode: 'scale' | 'rotate') => void;
};
