export type CatalogBrand = {
  id?: string;
  key: string;
  label: string;
  logoUri?: string;
  sort?: number;
};

export type CatalogModel = {
  id?: string;
  brandId?: string;
  brandName?: string;
  name: string;
  iconUri?: string;
  /** 旧版 DIY 编辑器手机壳底图，没有时回退默认图。 */
  caseBaseImageUri?: string;
  /** 手机真图/背图，用于编辑器底层和 3D 模型 base 贴图。 */
  caseBackImageUri?: string;
  /** 手机壳线稿透明图，用于标识可编辑区域，显示在底图和用户图层之间。 */
  caseLineImageUri?: string;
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
  previewImageUris: string[];
  /** 效果接口返回的 3D 模型地址，优先用于预览和详情。 */
  caseModelGlbUri?: string;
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
  previewImageUris: string[];
  /** 材质自身携带的 3D 模型地址，优先级高于机型接口返回值。 */
  caseModelGlbUri?: string;
  casePrice?: number;
  ringPrice?: number;
  sort?: number;
};
