/**
 * 工厂合成图的出血位宽度(像素)。
 * 设计图导出时上下左右各扩展 FACTORY_BLEED_EXPORT_PX,为工厂切割误差留提前量,
 * 防止切掉用户编辑边缘;无背景内容时该区域保持透明。
 */
export const FACTORY_BLEED_EXPORT_PX = 100;

/**
 * 打印区(定位/印刷区)尺寸(像素)。所有机型恒定:
 * 定位图资源均为 2367×5000,底部 750px 为预置白色块;
 * 设计图只需相对打印区(2367×4250,不含底部白块)水平垂直居中,输出仍为整图 2367×5000。
 * 机型的差异只在定位图"图片内容"(定位点位置),不影响尺寸,故此处不区分机型。
 */
export const FACTORY_KNIFE_PRINT_WIDTH = 2367;
export const FACTORY_KNIFE_PRINT_HEIGHT = 4250;

/**
 * 背景层定位图(knife1.png):正常定位图,始终用于合成背景图(print1)。
 * 2367×5000,已含底部白色块,无需前端手动建画布或填充底色。
 *
 * 【接口方案】不同机型的定位点位置不同,应走接口按机型下发;后端每个机型提供两个定位图字段
 * (正常 knife + 带磁环 knife)。本资源为模拟阶段占位(当前 knife1/knife2 = iPhone17 定位点),
 * 接口就绪后 resolve 应从机型数据取图,缺失时回退本地 mock。尺寸恒定,居中区用 FACTORY_KNIFE_PRINT_*。
 */
export const FACTORY_KNIFE_BG_IMAGE_ASSET = require('@/assets/images/knife1.png') as number;

/**
 * 前景层带磁环定位图(knife2.png):仅当用户选择"带磁环"时用于合成前景图(print2)。
 * 2367×5000,已含底部白色块。未选磁环时前景层统一使用 FACTORY_KNIFE_BG_IMAGE_ASSET。
 * 同 knife1,为 iPhone17 定位点的模拟占位资源,按机型下发时由接口替换。
 */
export const FACTORY_KNIFE_FG_RING_IMAGE_ASSET = require('@/assets/images/knife2.png') as number;
