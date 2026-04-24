import { http } from '@/api/client';
import type { ApiRequestConfig } from '@/api/types';

import type {
  ApiId,
  ApiResult,
  BizBrandBeanAO,
  BizBrandBeanVO,
  BizModelBeanAO,
  BizModelBeanVO,
  BizPhoneCaseBean,
  BizPhoneCaseBeanAO,
  BizPhoneCaseBeanVO,
  BizPictureBeanAO,
  BizPictureBeanVO,
  BizPictureTypeBeanAO,
  BizPictureTypeBeanVO,
  BizPrintEffectBean,
  BizPrintEffectBeanAO,
  BizPrintEffectBeanVO,
  BizStickerBeanAO,
  BizStickerBeanVO,
  BizStickerTypeBeanAO,
  BizStickerTypeBeanVO,
} from './openapi-types';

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
