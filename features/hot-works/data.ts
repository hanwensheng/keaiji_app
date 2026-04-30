export const HOT_WORK_CATEGORIES: string[] = [];

export type HotWorkCategory = string;
export type HotWorkTopic = string;

export type HotWorkItem = {
  id: string;
  title: string;
  categories: HotWorkTopic[];
  brandName?: string;
  modelLabel: string;
  craftLabel: string;
  materialLabel: string;
  heatLabel: string;
  previewUri?: string;
};

export const HOT_WORK_ITEMS: HotWorkItem[] = [];
