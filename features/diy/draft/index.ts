export { readDiyDraftIndex, deleteDiyDraft, duplicateDiyDraft, getActiveDiyDraftId, setActiveDiyDraftId, clearActiveDiyDraftId, clearAllDiyDrafts, saveDiyDraft, updatePersistedDiyDraft, loadDiyDraft, createDiyDraft } from './storage';
export { loadOrCreateDiyDraft, resolveDiyDraftSession, updateDraftProductSelection, clearDraftDesign, updateDraftCraftMode, replaceDraftDevice } from './session';
export { copyPickerAssetToDraft, copyLocalImageToDraft, addImageAssetToDraft, removeDraftAsset, prependDraftAsset, removeDraftAssetReference } from './assets';
export { requestSelectedImageCutout, replaceImageWithCutoutResult, storePendingCutoutAsset, clearPendingCutoutAsset, addCutoutAssetToDraft, syncRemoteCutoutLibrary, markPendingCutout, clearPendingCutout, resolvePendingCutoutScene } from './cutout';
export type { PreparedSelectedImageCutout } from './cutout';
export * from './product';

export { suspendDiyDraftSession, switchDiyDraftAccount, clearCurrentAccountDiyDrafts, prepareGuestDiyLogin, cancelGuestDiyLogin, getDiyDraftSessionVersion, subscribeToDiyDraftSession, isDiyDraftSessionReady } from './storage';
