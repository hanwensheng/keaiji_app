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
  /** DIY 编辑器手机壳底图，没有时回退默认底图。 */
  caseBaseImageUri?: string;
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
  casePrice?: number;
  ringPrice?: number;
  sort?: number;
};
