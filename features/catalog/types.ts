export type CatalogBrand = {
  id?: string;
  key: string;
  label: string;
  logoUri?: string;
  sort?: number;
};

/** 机型颜色变体(modelImgList 项)，用于 DIY 编辑器颜色轮播。 */
export type CatalogModelColorVariant = {
  /** 远端变体 pkId。 */
  id?: string;
  /** 变体颜色值(十六进制)，用于轮播指示圆点。 */
  color?: string;
  /** 变体底图(modelImg)。 */
  baseImageUri?: string;
  /** 变体镜头编辑图(modelEditImg)。 */
  maskImageUri?: string;
  /** 变体 3D 模型地址(modelLink3d)。 */
  modelGlbUri?: string;
  sort?: number;
};

export type CatalogModel = {
  id?: string;
  brandId?: string;
  brandName?: string;
  /** 接口返回的系统机型别名，用于首页自动识别。 */
  modelAliases?: string[];
  name: string;
  /** 颜色变体列表；非空时 DIY 编辑器默认取第一个变体作为当前资源。 */
  colorVariants?: CatalogModelColorVariant[];
  iconUri?: string;
  /** 旧版 DIY 编辑器手机壳底图，没有时回退默认图。 */
  caseBaseImageUri?: string;
  /** 手机真图/背图，用于编辑器底层和 3D 模型 base 贴图。 */
  caseBackImageUri?: string;
  /** 手机壳线稿透明图，用于标识可编辑区域，显示在底图和用户图层之间。 */
  caseLineImageUri?: string;
  /** 手机壳磁环线稿，仅带磁吸规格时显示在背景图和前景图之间。 */
  caseRingImageUri?: string;
  /** 机型定位图(modelCutterImg)，仅用于下单支付时工厂印刷图合成，不参与编辑画布渲染。 */
  caseKnifeImageUri?: string;
  /** 机型带磁环定位图(modelCutterRingImg)，仅在选择"带磁环"时的前景合成使用。 */
  caseKnifeRingImageUri?: string;
  /** 手机壳遮罩透明图，用于遮挡镜头等不可编辑区域，显示在最顶层。 */
  caseMaskImageUri?: string;
  /** 手机壳 GLB 模型地址，用于预览和详情。 */
  caseModelGlbUri?: string;
  isRing?: number;
  isShow?: number;
  sort?: number;
};

export type CatalogEffect = {
  id?: string;
  key: string;
  label: string;
  intro?: string;
  imageUri?: string;
  effectModelGlbUri?: string;
  modelLinks: string[];
  previewImageUris: string[];
  price?: number;
  craftMode: 'single' | 'dual';
  sort?: number;
};

export type CatalogMaterial = {
  id?: string;
  key: string;
  label: string;
  intro?: string;
  imageUri?: string;
  /** 手机壳材质 GLB 模型地址，用于材质 3D 预览。 */
  caseModelGlbUri?: string;
  previewImageUris: string[];
  casePrice?: number;
  ringPrice?: number;
  sort?: number;
};
