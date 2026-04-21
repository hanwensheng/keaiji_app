import type { ImageSourcePropType } from 'react-native';

export const HOT_WORK_CATEGORIES = ['热门', 'IP定制', '宠物', '闺蜜', '情侣'] as const;

export type HotWorkCategory = (typeof HOT_WORK_CATEGORIES)[number];
export type HotWorkTopic = Exclude<HotWorkCategory, '热门'>;

export type HotWorkItem = {
  id: string;
  title: string;
  categories: HotWorkTopic[];
  brandName?: string;
  modelLabel: string;
  craftLabel: string;
  materialLabel: string;
  heatLabel: string;
  previewSource: ImageSourcePropType;
};

const HOT_WORK_PREVIEW_1 = require('@/assets/images/hot-works/hot-work-1.png');
const HOT_WORK_PREVIEW_2 = require('@/assets/images/hot-works/hot-work-2.png');
const HOT_WORK_PREVIEW_3 = require('@/assets/images/hot-works/hot-work-3.png');
const HOT_WORK_PREVIEW_4 = require('@/assets/images/hot-works/hot-work-4.png');

export const HOT_WORK_ITEMS: HotWorkItem[] = [
  {
    id: 'hot-work-1',
    title: '抱月小熊',
    categories: ['情侣', 'IP定制'],
    brandName: 'Apple',
    modelLabel: '17pro-1',
    craftLabel: '双层云悬浮',
    materialLabel: '硅胶壳',
    heatLabel: '1.3k',
    previewSource: HOT_WORK_PREVIEW_1,
  },
  {
    id: 'hot-work-2',
    title: '软萌小队',
    categories: ['宠物', '闺蜜'],
    brandName: 'Apple',
    modelLabel: '17pro-1',
    craftLabel: '双层云悬浮',
    materialLabel: '硅胶壳',
    heatLabel: '1.3k',
    previewSource: HOT_WORK_PREVIEW_2,
  },
  {
    id: 'hot-work-3',
    title: '花花叠叠乐',
    categories: ['闺蜜', 'IP定制'],
    brandName: 'Apple',
    modelLabel: '17pro-1',
    craftLabel: '双层云悬浮',
    materialLabel: '硅胶壳',
    heatLabel: '1.3k',
    previewSource: HOT_WORK_PREVIEW_3,
  },
  {
    id: 'hot-work-4',
    title: 'YAYA! GO!',
    categories: ['IP定制', '情侣'],
    brandName: 'Apple',
    modelLabel: '17pro-1',
    craftLabel: '双层云悬浮',
    materialLabel: '硅胶壳',
    heatLabel: '1.3k',
    previewSource: HOT_WORK_PREVIEW_4,
  },
  {
    id: 'hot-work-5',
    title: '月亮抱抱',
    categories: ['宠物', '情侣'],
    brandName: 'Apple',
    modelLabel: '17pro-1',
    craftLabel: '双层云悬浮',
    materialLabel: '硅胶壳',
    heatLabel: '1.3k',
    previewSource: HOT_WORK_PREVIEW_1,
  },
  {
    id: 'hot-work-6',
    title: '可爱集合',
    categories: ['宠物', '闺蜜'],
    brandName: 'Apple',
    modelLabel: '17pro-1',
    craftLabel: '双层云悬浮',
    materialLabel: '硅胶壳',
    heatLabel: '1.3k',
    previewSource: HOT_WORK_PREVIEW_2,
  },
];
