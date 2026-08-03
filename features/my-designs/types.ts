export type UserDesignRecord = {
  id: string;
  brandId?: string;
  brandName?: string;
  modelId?: string;
  modelName: string;
  phoneCaseId?: string;
  materialLabel?: string;
  effectId?: string;
  effectLabel?: string;
  showImg?: string;
  /** The final composited GLB returned by the server. Do not apply DIY textures again. */
  showModel?: string;
  printImg1?: string;
  printImg2?: string;
  createdAt?: string;
  updatedAt: string;
};
