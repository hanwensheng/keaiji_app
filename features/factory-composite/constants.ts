/**
 * 工厂合成图的出血位宽度(像素)。
 * 设计图导出时上下左右各扩展 FACTORY_BLEED_EXPORT_PX,为工厂切割误差留提前量,
 * 防止切掉用户编辑边缘;无背景内容时该区域保持透明。
 */
export const FACTORY_BLEED_EXPORT_PX = 100;

/**
 * 模拟阶段使用的本地定位图资源(2170×4168,透明底 + 四角定位点)。
 * 正式定位图接口就绪后切换为远端 URL,尺寸以实际文件像素为准。
 */
export const FACTORY_KNIFE_IMAGE_ASSET = require('@/assets/images/knife.png') as number;
