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
  /** 机型裸板 GLB。新记录由详情通过印刷图实时叠加；历史合成 GLB 仍可直接展示。 */
  showModel?: string;
  /** 后端补充后优先使用，用于区分裸板和历史合成 GLB。 */
  showModelType?: 'raw-model' | 'composited-model';
  printImg1?: string;
  printImg2?: string;
  createdAt?: string;
  updatedAt: string;
};
