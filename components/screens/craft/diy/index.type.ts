/** DIY 入口沿用现有轻量路由参数，不传递草稿正文或图片。 */
export type DiyEditorRouteParams = {
  draftId?: string | string[];
  model?: string | string[];
  brand?: string | string[];
};

export type DiyEditorEntryState = {
  isLoading: boolean;
  mode: 'single' | 'dual';
};
