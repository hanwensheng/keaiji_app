/** 接口返回的展示内容；示例数据仅用于支付接口接入前的页面联调。 */
export type CutoutPackage = { id: string; price: number; count: number; description: string; badge?: string };
export type CutoutPurchaseContent = { headerImageUri?: string; title: string; subtitle: string; packages: CutoutPackage[]; notices: string[] };
export const CUTOUT_PURCHASE_PREVIEW: CutoutPurchaseContent = {
  title: '解锁抠图功能', subtitle: '轻松抠图，创作更自由',
  packages: [
    { id: '12', price: 5, count: 12, description: '新手首选，轻松体验', badge: '95%用户选择' },
    { id: '28', price: 10, count: 28, description: '高频使用，更加实惠' },
    { id: '60', price: 20, count: 60, description: '畅享创作，尽情发挥' },
  ],
  notices: ['购买须知内容将在接口接入后展示。'],
};
