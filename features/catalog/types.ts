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
  sort?: number;
};

