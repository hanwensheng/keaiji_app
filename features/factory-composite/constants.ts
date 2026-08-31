/**
 * 工厂合成图的出血位宽度(像素)。
 * 设计图导出时上下左右各扩展 FACTORY_BLEED_EXPORT_PX,为工厂切割误差留提前量,
 * 防止切掉用户编辑边缘;无背景内容时该区域保持透明。
 */
export const FACTORY_BLEED_EXPORT_PX = 100;

/**
 * 模拟阶段使用的本地定位图资源(2367×4250,透明底 + 四角定位点)。
 * 按产品要求:所有机型统一使用本地定位图,不做机型差异化接口。
 */
export const FACTORY_KNIFE_IMAGE_ASSET = require('@/assets/images/knife.png') as number;

/**
 * 最终工厂出图的画布尺寸(像素)与底色。
 * 合成 = 定位图(含居中设计)贴到画布左上角(top:0/left:0),画面未覆盖区域
 * (如底部)填充底色。像素不变,仅用于上传文件的厂内排版约定。
 */
export const FACTORY_FINAL_CANVAS_WIDTH = 2367;
export const FACTORY_FINAL_CANVAS_HEIGHT = 5000;
export const FACTORY_FINAL_CANVAS_BG_COLOR = '#FFFFFF';
