import { http } from '@/api/client';
import type { ApiRequestConfig } from '@/api/types';

import type {
  ApiId,
  ApiResult,
  BizBrandBeanAO,
  BizBrandBeanVO,
  BizCutoutBean,
  BizCutoutOrderBeanVO,
  BizCutoutOrderFindPageAO,
  BizCutoutOrderSaveAO,
  BizFontBeanAO,
  BizFontBeanVO,
  BizModelBeanAO,
  BizModelBeanVO,
  BizPhoneCaseBean,
  BizPhoneCaseBeanAO,
  BizPhoneCaseBeanVO,
  BizPictureBeanAO,
  BizPictureBeanVO,
  BizPictureTypeBeanAO,
  BizPictureTypeBeanVO,
  BizPopularDesignBean,
  BizPopularDesignBeanAO,
  BizPopularDesignBeanVO,
  BizPopularDesignTagBean,
  BizPopularDesignTagBeanAO,
  BizPopularDesignTagBeanVO,
  BizPrintEffectBean,
  BizPrintEffectBeanAO,
  BizPrintEffectBeanVO,
  BizStickerBeanAO,
  BizStickerBeanVO,
  BizStickerTypeBeanAO,
  BizStickerTypeBeanVO,
} from './openapi-types';

/** DIY 编辑器字体接口。 */
export const fontApi = {
  findAllBySearch(payload: BizFontBeanAO = {}, config?: ApiRequestConfig) {
    return http.post<ApiResult<BizFontBeanVO[]>>('/v1/bizFont/findAllBySearch', payload, config);
  },
};

/**
 * 品牌接口。
 */
export const brandApi = {
  findAllBySearch(payload: BizBrandBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<BizBrandBeanVO[]>>('/v1/bizBrand/findAllBySearch', payload, config);
  },
};

/**
 * 品牌型号接口。
 */
export const modelApi = {
  findAllBySearch(payload: BizModelBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<BizModelBeanVO[]>>('/v1/bizModel/findAllBySearch', payload, config);
  },
};

/**
 * 手机壳材质接口。
 */
export const phoneCaseApi = {
  findAllBySearch(payload: BizPhoneCaseBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<BizPhoneCaseBeanVO[]>>(
      '/v1/bizPhoneCase/findAllBySearch',
      payload,
      config
    );
  },

  findById(pkId: ApiId, config?: ApiRequestConfig) {
    return http.get<ApiResult<BizPhoneCaseBean>>(`/v1/bizPhoneCase/findById/${pkId}`, config);
  },
};

/**
 * 编辑器图片接口。
 */
export const pictureApi = {
  findPageBySearch(payload: BizPictureBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<BizPictureBeanVO[]>>('/v1/bizPicture/findPageBySearch', payload, config);
  },
};

/**
 * 编辑器图片分类接口。
 */
export const pictureTypeApi = {
  findAllBySearch(payload: BizPictureTypeBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<BizPictureTypeBeanVO[]>>(
      '/v1/bizPictureType/findAllBySearch',
      payload,
      config
    );
  },

  findPageBySearch(payload: BizPictureTypeBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<BizPictureTypeBeanVO[]>>(
      '/v1/bizPictureType/findPageBySearch',
      payload,
      config
    );
  },
};

/**
 * 热门作品接口。
 */
export const popularDesignApi = {
  findPageBySearch(payload: BizPopularDesignBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<BizPopularDesignBeanVO[]>>(
      '/v1/bizPopularDesign/findPageBySearch',
      payload,
      config
    );
  },

  findById(pkId: ApiId, config?: ApiRequestConfig) {
    return http.get<ApiResult<BizPopularDesignBean>>(`/v1/bizPopularDesign/findById/${pkId}`, config);
  },
};

/**
 * 热门作品标签接口。
 */
export const popularDesignTagApi = {
  findAllBySearch(payload: BizPopularDesignTagBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<BizPopularDesignTagBeanVO[]>>(
      '/v1/bizPopularDesignTag/findAllBySearch',
      payload,
      config
    );
  },

  findPageBySearch(payload: BizPopularDesignTagBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<BizPopularDesignTagBeanVO[]>>(
      '/v1/bizPopularDesignTag/findPageBySearch',
      payload,
      config
    );
  },

  findById(pkId: ApiId, config?: ApiRequestConfig) {
    return http.get<ApiResult<BizPopularDesignTagBean>>(
      `/v1/bizPopularDesignTag/findById/${pkId}`,
      config
    );
  },
};

/**
 * 设计工艺接口。
 */
export const printEffectApi = {
  findAllBySearch(payload: BizPrintEffectBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<BizPrintEffectBeanVO[]>>(
      '/v1/bizPrintEffect/findAllBySearch',
      payload,
      config
    );
  },

  findById(pkId: ApiId, config?: ApiRequestConfig) {
    return http.get<ApiResult<BizPrintEffectBean>>(`/v1/bizPrintEffect/findById/${pkId}`, config);
  },

  findPageBySearch(payload: BizPrintEffectBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<BizPrintEffectBeanVO[]>>(
      '/v1/bizPrintEffect/findPageBySearch',
      payload,
      config
    );
  },
};

/**
 * 编辑器贴纸接口。
 */
export const stickerApi = {
  findPageBySearch(payload: BizStickerBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<BizStickerBeanVO[]>>('/v1/bizSticker/findPageBySearch', payload, config);
  },
};

/**
 * 编辑器贴纸分类接口。
 */
export const stickerTypeApi = {
  findAllBySearch(payload: BizStickerTypeBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<BizStickerTypeBeanVO[]>>(
      '/v1/bizStickerType/findAllBySearch',
      payload,
      config
    );
  },

  findPageBySearch(payload: BizStickerTypeBeanAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<BizStickerTypeBeanVO[]>>(
      '/v1/bizStickerType/findPageBySearch',
      payload,
      config
    );
  },
};

/**
 * 抠图权益配置接口。
 */
export const bizCutoutApi = {
  find(config?: ApiRequestConfig) {
    return http.get<ApiResult<BizCutoutBean>>('/v1/bizCutout/find', config);
  },
};

/**
 * 抠图权益订单接口。
 */
export const bizCutoutOrderApi = {
  save(payload: BizCutoutOrderSaveAO, config?: ApiRequestConfig) {
    return http.post<ApiResult<unknown>>('/v1/bizCutoutOrder/save', payload, config);
  },

  pay(id: ApiId, config?: ApiRequestConfig) {
    return http.post<ApiResult<unknown>>(`/v1/bizCutoutOrder/pay/${id}`, undefined, config);
  },

  findPageBySearch(payload: BizCutoutOrderFindPageAO, config?: ApiRequestConfig) {
    return http.post<
      ApiResult<
        | BizCutoutOrderBeanVO[]
        | {
            records?: BizCutoutOrderBeanVO[];
            list?: BizCutoutOrderBeanVO[];
            rows?: BizCutoutOrderBeanVO[];
          }
      >
    >('/v1/bizCutoutOrder/findPageBySearch', payload, config);
  },
};
