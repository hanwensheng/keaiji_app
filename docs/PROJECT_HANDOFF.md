# Keaiji App Handoff Map

Last updated: 2026-06-23

This document is a compact project map for humans and models. It explains the screens, major components, data modules, and the main call chains without requiring a full repo scan.

## 1. Project Shape

- App type: Expo Router / React Native app.
- Entry: `expo-router/entry`, configured in `package.json`.
- Root layout: `app/_layout.tsx`.
- Tab layout: `app/(tabs)/_layout.tsx`.
- Screen implementation lives under `components/screens/**`; route files in `app/**` are mostly thin wrappers.
- Reusable UI lives under `components/ui`, `components/select`, `components/phone-case`, `components/diy-editor`, `components/home`, `components/mine`, `components/order`.
- Business/data code lives under `features/**`.
- HTTP wrappers live under `api/**`.
- Native helper module: `modules/keaiji-exit-app`.

Important commands:

```bash
npm run start
npm run android
npm run ios
npm run lint
npx tsc --noEmit
npm run viewer:build
```

Known current type-check caveat: `npx tsc --noEmit` fails on pre-existing errors in `select-device-model-screen.tsx`, `features/diy-editor/repository.ts`, and `features/diy-editor/sticker-repository.ts`.

## 2. Boot And Global Providers

### `app/_layout.tsx`

Responsibilities:

- Loads custom DIY fonts with `expo-font`.
- Disables font scaling globally for `Text` and `TextInput`.
- Initializes auth session via `initializeAuthSession`.
- Registers auth-expired interceptor handler; expired auth redirects to `/mine-login`.
- Mounts `GestureHandlerRootView`, `SafeAreaProvider`, navigation theme, root `Stack`, `GlobalToastHost`, and status bar.

Call chain:

```text
Expo entry
  -> app/_layout.tsx
  -> initializeAuthSession()
  -> registerAuthInterceptorHandlers()
  -> Stack routes
  -> GlobalToastHost
```

### `app/(tabs)/_layout.tsx`

Responsibilities:

- Creates bottom tabs for `home`, `hot`, `mine`.
- Uses `FloatingTabBar`.
- Guards the Mine tab: if no access token, prevents tab switch and pushes `/mine-login`.

Call chain:

```text
Tabs
  -> FloatingTabBar
  -> home: SelectCraftScreen
  -> hot: HotWorksScreen
  -> mine: MineScreen or /mine-login
```

## 3. Route To Screen Map

Most route files are wrappers that import a screen from `components/screens`.

### Tabs

| Route | Screen | Main Purpose |
| --- | --- | --- |
| `/home` | `SelectCraftScreen` | Home/workbench: device/effect/material/DIY flow and my designs. |
| `/hot` | `HotWorksScreen` | Popular works feed. |
| `/mine` | `MineScreen` | Account center. Guarded by tab layout. |

### Craft And DIY

| Route | Screen | Main Purpose |
| --- | --- | --- |
| `/select-device-model` | `SelectDeviceModelScreen` | Pick brand and phone model. |
| `/select-effect` | `SelectEffectScreen` | Pick presentation effect and view effect models. |
| `/effect-model-preview` | `EffectModelPreviewScreen` | Full-screen effect model carousel. |
| `/select-material` | `SelectMaterialScreen` | Pick material and material variant. |
| `/material-model-preview` | `MaterialModelPreviewScreen` | Full-screen material model preview. |
| `/diy-editor` | `DiyEditorScreen` | Loads draft and chooses single or dual layer editor. |
| `/diy-image-crop` | `DiyImageCropScreen` | Crop picked image before adding to DIY. |
| `/design-preview` | `DesignPreviewScreen` | 3D/fallback preview for DIY design before submit/order. |
| `/my-design-detail` | `MyDesignDetailScreen` | Detail for a saved local design draft. |
| `/missing-device-model` | `MissingDeviceModelScreen` | Submit unsupported phone model request. |
| `/missing-device-model-success` | `MissingDeviceModelSuccessScreen` | Success page after unsupported model request. |

### Account And Mine

| Route | Screen | Main Purpose |
| --- | --- | --- |
| `/mine-login` | `LoginScreen` | Login options: one-tap, phone, WeChat. |
| `/mine-phone-login` | `PhoneLoginScreen` | Phone input and SMS-code request. Also supports WeChat bind mode. |
| `/mine-login-code` | `LoginCodeScreen` | SMS code input and login/bind submit. |
| `/mine-settings` | `SettingsScreen` | App/account settings. |
| `/mine-account-security` | `AccountSecurityScreen` | Phone/WeChat/security entries. |
| `/mine-set-phone-verify` | `SetPhoneVerifyScreen` | Verify current phone before changing phone. |
| `/mine-set-phone` | `SetPhoneScreen` | Set new phone number. |
| `/mine-system-permissions` | `SystemPermissionsScreen` | Permission explanations/settings. |
| `/mine-about` | `AboutScreen` | About app, logo, version, agreements. |
| `/mine-faq` | `FaqScreen` | FAQ. |
| `/mine-help-feedback` | `HelpFeedbackScreen` | Feedback form and service phone. |
| `/mine-invite-friends` | `InviteFriendsScreen` | Invite code and invite progress. |
| `/mine-service-allowance` | `ServiceAllowanceScreen` | Invite/service allowance page. |
| `/mine-coupons` | `CouponsScreen` | Coupon list. |
| `/mine-addresses` | `AddressManagementScreen` | Address list/default/delete. |
| `/mine-address-create` | `AddAddressScreen` | Create address. |
| `/mine-address-edit` | `EditAddressScreen` | Edit address. |
| `/mine-account-deletion` | `AccountDeletionScreen` | Account deletion flow. |

### Orders

| Route | Screen | Main Purpose |
| --- | --- | --- |
| `/mine-orders` | `MyOrdersScreen` | Order list with status tabs. |
| `/order-confirm` | `OrderConfirmScreen` | Confirm address/coupon/quantity and create order. |
| `/order-detail` | `OrderDetailScreen` | Order detail, pay, cancel, refund, receive. |
| `/order-review` | `OrderReviewScreen` | Submit order review. |
| `/order-success` | `OrderSuccessScreen` | Payment/order success page. |

### Legal And Marketing

| Route | Screen | Main Purpose |
| --- | --- | --- |
| `/service-agreement` | `ServiceAgreementScreen` | Built-in service agreement. |
| `/privacy-policy` | `PrivacyPolicyScreen` | Built-in privacy policy. |
| `/account-deletion-agreement` | `AccountDeletionAgreementScreen` | Account deletion agreement. |
| `/carrier-auth-agreements` | `CarrierAuthAgreementsScreen` | One-tap carrier agreements. |
| `/legal-webview` | `LegalWebViewScreen` | Remote agreement WebView. |
| `/welcome-gift` | `WelcomeGiftScreen` | Marketing welcome gift page. |
| `/hot-work-detail` | `HotWorkDetailScreen` | Popular work detail. |

## 4. Main User Flows

### 4.1 Launch And Consent

Files:

- `components/onboarding/launch-screen.tsx`
- `components/onboarding/privacy-consent-modal.tsx`
- `hooks/use-launch-gates.ts`
- `features/general-setting/repository.ts`

Flow:

```text
app/index.tsx
  -> LaunchScreen
  -> useLaunchGates
  -> privacy consent / welcome gift / app settings gates
  -> router.replace('/home') or show modal
```

Notes:

- Launch screen is the first visible route.
- Agreement buttons route to legal screens or WebView.
- Privacy consent modal must not flash the home page behind agreement detail.

### 4.2 Home Craft Workbench

Files:

- `components/screens/craft/select-craft-screen.tsx`
- `components/home/home-entry-overlay.tsx`
- `components/home/my-designs-panel.tsx`
- `components/select/selection-page-shell.tsx`
- `features/diy-editor/repository.ts`
- `features/device/supported-device-draft.ts`
- `features/catalog/repository.ts`

Responsibilities:

- Shows current craft workflow cards: phone model, effect, material, DIY design.
- Shows local draft tabs and "my designs".
- Detects current device model and can auto-create draft for supported devices.
- Opens selection screens and DIY editor.
- Opens design preview session.
- Creates order entry after design is ready.

Typical call chain:

```text
/home
  -> SelectCraftScreen
  -> listCatalogBrands/listCatalogEffects/listCatalogMaterials
  -> readDiyDraftIndex/loadDiyDraft/resolveDiyDraftSession
  -> StepCard actions
       -> /select-device-model
       -> /select-effect
       -> /select-material
       -> /diy-editor
       -> createPreviewSession -> /design-preview
       -> /order-confirm
```

Important state:

- `DiyDraft.product` stores brand/model/effect/material/craftMode and model assets.
- `DiyDraft.summary` stores content flags and preview/print image URIs.
- `setActiveDiyDraftId` decides which draft is currently active.

### 4.3 Device Selection

Files:

- `components/screens/craft/select-device-model-screen.tsx`
- `components/device-model/brand-switch-tabs.tsx`
- `features/catalog/repository.ts`
- `features/diy-editor/repository.ts`

Responsibilities:

- Lists brands and models.
- Updates the current draft product with selected model and model assets.
- Supports missing model feedback path.

Call chain:

```text
/select-device-model
  -> SelectDeviceModelScreen
  -> listCatalogBrands()
  -> listCatalogModelsByBrand(brand)
  -> replaceDraftDevice/updateDraftProductSelection
  -> back to /home or next step
```

### 4.4 Effect Selection And Preview

Files:

- `components/screens/craft/select-effect-screen.tsx`
- `components/screens/craft/effect-model-preview-screen.tsx`
- `components/screens/craft/effect-media-stage.tsx`
- `features/catalog/effect-media.ts`
- `features/catalog/repository.ts`

Responsibilities:

- Lists effects and maps them to media items.
- Updates draft effect and craft mode.
- Displays mixed image/model carousel.
- Opens full-screen preview.

Call chain:

```text
/select-effect
  -> SelectEffectScreen
  -> listCatalogEffects()
  -> buildCatalogEffectMediaItems(effect, 'mixed')
  -> EffectMediaStage
  -> updateDraftCraftMode/updateDraftProductSelection
  -> /effect-model-preview for full screen
```

Important recent behavior:

- `EffectMediaStage` detects conservative devices:
  - screen width <= 360, or device year <= 2020, or memory <= 4GB.
  - Conservative devices render only the center model; side WebViews/previews are not mounted.
- `SelectEffectScreen` remounts the stage after returning from full-screen preview to recover stale WebGL/WebView contexts.

### 4.5 Material Selection And Preview

Files:

- `components/screens/craft/select-material-screen.tsx`
- `components/screens/craft/material-model-preview-screen.tsx`
- `components/select/selection-option-page.tsx`
- `features/catalog/repository.ts`

Responsibilities:

- Lists materials and material variants.
- Updates draft material selection and prices.
- Shows material model preview.

Call chain:

```text
/select-material
  -> SelectMaterialScreen
  -> listCatalogMaterials()
  -> SelectionOptionPage
  -> updateDraftProductSelection
  -> /material-model-preview
```

### 4.6 DIY Editor

Files:

- `components/screens/craft/diy-editor-screen.tsx`
- `components/screens/craft/single-layer-diy-editor-screen.tsx`
- `components/screens/craft/dual-layer-diy-editor-screen.tsx`
- `components/screens/craft/diy-editor-workspace.tsx`
- `features/diy-editor/use-diy-editor.ts`
- `features/diy-editor/repository.ts`
- `features/diy-editor/types.ts`

Responsibilities:

- `DiyEditorScreen` loads draft using `useDiyEditor`.
- It chooses single or dual editor based on `draft.product.craftMode`.
- Both single and dual modes use `DiyEditorWorkspace`; `mode` controls active scenes and export behavior.
- Workspace handles canvas, toolbar, panels, preview, submit, cutout, and save.

Call chain:

```text
/diy-editor
  -> DiyEditorScreen
  -> useDiyEditor({ draftId, modelName, brandName })
  -> resolveDiyDraftSession/loadOrCreateDiyDraft
  -> draft.product.craftMode
       -> SingleLayerDiyEditorScreen
       -> DualLayerDiyEditorScreen
  -> DiyEditorWorkspace
  -> DiyEditorCanvas + panels + toolbar
```

Core editor components:

- `DiyEditorCanvas`: renders base phone image, editable elements, line/mask overlays, handles gestures.
- `DiyCanvasElement`: renders image/cutout/text/sticker element with transform.
- `DiyEditorSelectionOverlay`: bounding box and resize/rotate affordances.
- `DiyEditorSelectionActions`: duplicate, flip, layer order, opacity, delete, lock/visibility.
- `DiyEditorToolbar`: bottom tool entry row.
- `DiyImagePanel`: choose image.
- `DiyCutoutPanel`: choose/capture image for cutout and show cutout library.
- `DiyCutoutGuideSheet`: guide before cutout.
- `DiyCutoutResultSheet`: result confirmation after cutout.
- `DiyTextPanel`: edit text, color, size, font.
- `DiyStickerPanel`: remote sticker styles and sticker list.
- `DiyLayersPanel`: element order, visibility, lock.
- `DiyEditorPreviewModal`: in-editor preview.
- `DiyEditorSubmitConfirmModal`: submit confirmation.
- `DiyEditorOpacitySlider`: opacity control.

DIY data model:

```text
DiyDraft
  product: brand/model/effect/material/model assets/craft mode
  scenes.background.elements
  scenes.foreground.elements
  assets[]
  summary: content flags + preview/print URIs
```

Single vs dual preview rule:

- Single mode: print image 1 is the final user layer.
- Dual mode:
  - Only step 1 background exists: preview should show background on model.
  - Step 1 and step 2 both exist: preview should show only step 2 foreground on model; step 1 background should not appear on the model.

### 4.7 Image Crop And Cutout

Files:

- `components/screens/craft/diy-image-crop-screen.tsx`
- `features/diy-editor/crop-utils.ts`
- `features/diy-editor/repository.ts`
- `api/modules/user.ts`

Responsibilities:

- Crops selected image before inserting into draft.
- Handles crop geometry, aspect ratio, and gesture resizing.
- Can store pending cutout asset and return to editor.

Call chain:

```text
DiyEditorWorkspace/useDiyEditor
  -> router.push('/diy-image-crop')
  -> DiyImageCropScreen
  -> crop-utils
  -> copyLocalImageToDraft/addImageAssetToDraft/storePendingCutoutAsset
  -> back to /diy-editor
```

### 4.8 Design Preview And 3D Model Rendering

Files:

- `components/screens/craft/design-preview-screen.tsx`
- `features/diy-editor/preview-session.ts`
- `components/phone-case/phone-case-design-preview.tsx`
- `components/phone-case/phone-case-model-viewer.tsx`
- `assets/phone-case-viewer/phone-case-viewer.bundle`

Responsibilities:

- Preview screens do not pass large image data through route params. They create an in-memory preview session and pass `sessionId`.
- `PhoneCaseDesignPreview` chooses model WebView or fallback image/composite preview.
- `PhoneCaseModelViewer` builds an HTML/Three.js WebView and applies model/textures.
- `viewer:build` rebuilds the bundled viewer asset.

Call chain:

```text
createPreviewSession(payload)
  -> router.push('/design-preview?sessionId=...')
  -> DesignPreviewScreen
  -> readPreviewSession(sessionId)
  -> PhoneCaseDesignPreview
       -> PhoneCaseModelViewer
       -> fallback image/composite if model fails
```

Important recent behavior:

- WebView has a `webViewRevision` key and remount recovery for focus/app-active transitions.
- Android `onRenderProcessGone` and iOS `onContentProcessDidTerminate` remount the WebView.
- Model load logs texture application state.
- Be careful with strict texture validation: some model mesh names may differ.

### 4.9 Orders

Files:

- `components/screens/order/my-orders-screen.tsx`
- `components/screens/order/order-confirm-screen.tsx`
- `components/screens/order/order-detail-screen.tsx`
- `components/screens/order/order-review-screen.tsx`
- `components/screens/order/order-success-screen.tsx`
- `components/order/order-ui.tsx`
- `components/order/order-sheet-ui.tsx`
- `features/order/repository.ts`
- `features/order/use-orders.ts`
- `features/order/display-status.ts`
- `features/wechat/client.ts`

Responsibilities:

- Confirm order from a ready design.
- Create order, pay with WeChat, list orders, handle status actions.
- Submit reviews.

Call chain:

```text
/order-confirm
  -> OrderConfirmScreen
  -> load account addresses/coupons
  -> createOrder
  -> requestWechatPay
  -> /order-success or /order-detail

/mine-orders
  -> MyOrdersScreen
  -> useOrders/loadOrderRecords
  -> /order-detail
```

Order snapshot:

- `OrderProductSnapshot` stores preview image, model assets, background/foreground textures, selected model/effect/material, prices.
- Order screens should not depend on live draft state after order creation.

### 4.10 Account, Login, And Profile

Files:

- `components/screens/mine/login-screen.tsx`
- `components/screens/mine/phone-login-screen.tsx`
- `components/screens/mine/login-code-screen.tsx`
- `features/account/use-account-profile.ts`
- `features/account/repository.ts`
- `features/wechat/client.ts`
- `features/account/one-tap-client.ts`
- `api/auth-storage.ts`
- `api/interceptors.ts`

Responsibilities:

- Supports SMS login, one-tap login, WeChat login, and WeChat phone bind.
- Stores tokens and account profile.
- Handles auth expiration globally.

Call chains:

```text
SMS login:
LoginScreen -> /mine-phone-login -> PhoneLoginScreen -> requestSmsLoginCode
  -> /mine-login-code -> LoginCodeScreen -> loginWithSmsCode
  -> syncProfileAfterLogin -> returnAfterLogin

WeChat login:
LoginScreen -> requestWechatLoginCode -> loginWithWechatAuth
  -> success: syncProfileAfterLogin
  -> unbound phone: /mine-phone-login?mode=wechat-bind -> LoginCodeScreen -> bindWechatPhoneAndLogin

One tap:
LoginScreen -> loginWithOneTap -> syncProfileAfterLogin
```

### 4.11 Mine Pages

Files:

- `components/screens/mine/mine-screen.tsx`
- `components/mine/mine-ui.tsx`
- `components/mine/contact-service-sheet.tsx`
- `features/account/repository.ts`
- `features/account/use-account-profile.ts`

Responsibilities:

- `MineScreen` is the account center.
- `MinePageShell`, `MineCard`, and related UI helpers live in `mine-ui`.
- Account security, phone change, settings, about, FAQ, feedback, invite, coupons, addresses all use `features/account/repository.ts` for profile-ish data.

Key pages:

- `AccountSecurityScreen`: phone and WeChat binding state.
- `SetPhoneVerifyScreen` -> `SetPhoneScreen`: phone change.
- `AddressManagementScreen` -> `AddAddressScreen`/`EditAddressScreen`: address CRUD and server-side address parse.
- `InviteFriendsScreen` -> `ServiceAllowanceScreen`: invite program and allowance.
- `AccountDeletionScreen`: permanent deletion path.

### 4.12 Hot Works

Files:

- `components/screens/tabs/hot-screen.tsx`
- `components/screens/tabs/hot-work-detail-screen.tsx`
- `features/hot-works/data.ts`
- `components/phone-case/phone-case-design-preview.tsx`

Responsibilities:

- Lists popular works and tags.
- Detail page displays work metadata and 3D/fallback preview using provided textures.

Call chain:

```text
/hot
  -> HotWorksScreen
  -> list hot work tags/items
  -> /hot-work-detail
  -> HotWorkDetailScreen
  -> PhoneCaseDesignPreview
```

## 5. Feature Modules

### `api/**`

- `client.ts`: Axios wrapper.
- `env.ts`: API and WebSocket env resolution.
- `auth-storage.ts`: access/refresh tokens and auth interceptor handlers.
- `auth-session.ts`: boot-time auth initialization.
- `interceptors.ts`: request/response interceptors, auth handling.
- `errors.ts`: normalizes API errors.
- `result.ts`: unwraps backend `ApiResult`.
- `debug-log.ts`: sensitive-data redacted logging.
- `websocket.ts`: generic WebSocket client.
- `modules/*.ts`: endpoint wrappers for auth, catalog, order, user, app/general setting.

### `features/catalog`

- Remote catalog for brands, models, effects, materials.
- `effect-media.ts` maps `CatalogEffect` into image/model carousel items and counters.
- Used heavily by craft selection, effect preview, material selection, and supported device detection.

### `features/diy-editor`

- `types.ts`: draft, scene, element, asset, summary types.
- `constants.ts`: canvas size, tool labels, font presets, color presets.
- `repository.ts`: local draft persistence, assets, draft updates, cutout library sync.
- `use-diy-editor.ts`: editor state/actions hook.
- `crop-utils.ts`: crop math.
- `preview-session.ts`: in-memory bridge from editor/workbench to preview route.
- `sticker-repository.ts`: remote sticker categories/presets.

### `features/account`

- Profile, login, phone binding, WeChat binding, addresses, coupons, invite program, feedback, account deletion.
- `use-account-profile.ts` is the UI-facing account hook.
- `repository.ts` maps remote data and provides high-level account actions.
- `login-navigation.ts` and `login-return-to.ts` coordinate post-login return.
- `one-tap-client.ts` wraps carrier one-tap auth.

### `features/order`

- Order list/detail/create/pay-related local/remote mapping.
- `use-orders.ts` manages list state.
- `display-status.ts` maps order statuses to labels/actions.

### `features/wechat`

- `client.ts` wraps `expo-wechat`.
- Supports WeChat login code request and WeChat Pay.
- Has simulation guards for development env.

### `features/app-cache`

- Model cache, upload helper, app reset signal.
- `model-cache.ts` is used before loading model URLs into WebView/Three.js.
- `upload-repository.ts` supports image uploads for draft/order/review paths.

### `features/device`

- `native-device-info.ts`: current device model info.
- `supported-device-draft.ts`: attempts to match current device against catalog and create a draft.

### `features/sheet-queue`

- Small global queue for action sheets/bottom sheets and button lock.

## 6. Reusable Component Groups

### `components/select`

- `SelectionPageShell`: generic dark-preview selection page layout with header, preview stage, option list, and bottom actions.
- `SelectionOptionPage`: higher-level option grid/list selection page.
- `select-options.ts`: legacy/static option helpers and craft mode resolver.

### `components/phone-case`

- `PhoneCaseDesignPreview`: main 3D/fallback preview component.
- `PhoneCaseModelViewer`: WebView + Three.js GLB renderer; applies base/material/background/foreground/mask textures.
- `PhoneCaseEffectStageViewer`: older/specialized effect-stage viewer.

### `components/diy-editor`

See DIY editor section. This group is editor-only and should remain isolated from order/account UI.

### `components/ui`

- `AlignedTextInput`: single-line TextInput baseline normalization. Current rule: no `lineHeight`; iOS has zero vertical padding; Android uses `textAlignVertical: center` and `includeFontPadding: false`.
- `BottomSheetModal`, `StandardBottomSheet`, `ConfirmActionSheet`, `ConfirmDialogModal`: modal/sheet primitives.
- `ChinaRegionField`, `ChinaRegionPickerSheet`: address region picker.
- `AppToast`, `GlobalToastHost`, `toast-service`: global toast.
- `button-text.ts`: button label style helper.
- `empty-data.tsx`, `app-illustrations.tsx`: empty/illustration helpers.

### `components/home`

- `HomeEntryOverlay`: boot/home overlay for starting supported-device workflow.
- `HomeStartPanel`: entry card panel.
- `MyDesignsPanel`: local designs grid/list.
- `DeviceNotDetectedSheet`, `UnsupportedDeviceSheet`: device detection fallbacks.

### `components/mine`

- `mine-ui.tsx`: shared page shell/cards/buttons for Mine pages.
- `mine-icons.tsx`: Mine icons.
- `contact-service-sheet.tsx`: service contact sheet.

### `components/order`

- `order-ui.tsx`: order cards, product rows, status sections, price UI, buttons.
- `order-sheet-ui.tsx`: order bottom sheet helpers.
- `order-icons.tsx`: order icons.

### `components/tab-icons`

- Custom floating tab bar and active/inactive SVG icons.

## 7. Data And Asset Flow

### Draft To Preview

```text
DiyEditorWorkspace or SelectCraftScreen
  -> export/capture current draft images
  -> createPreviewSession({
       imageUri,
       modelUrl,
       baseTextureUri,
       caseMaterialTextureUri,
       maskTextureUri,
       backgroundTextureUri,
       foregroundTextureUri
     })
  -> /design-preview?sessionId=...
  -> DesignPreviewScreen
  -> PhoneCaseDesignPreview
```

### Draft To Order

```text
DiyEditorWorkspace submit or SelectCraftScreen submit
  -> ensure draft summary has renderedPreviewUri and print images
  -> /order-confirm?draftId=...
  -> OrderConfirmScreen
  -> resolve draft/order product snapshot
  -> createOrder
  -> requestWechatPay
```

### Remote Catalog To Draft

```text
listCatalogBrands/listCatalogModelsByBrand
  -> selected CatalogModel
  -> updateDraftProductSelection/replaceDraftDevice
  -> DiyDraft.product.caseBackImageUri/caseLineImageUri/caseMaskImageUri/caseModelGlbUri
```

### Account Auth To Requests

```text
login success
  -> setAuthTokens
  -> saveAccountProfile
  -> API interceptor adds token
  -> 401/auth expired
  -> registered handler redirects to /mine-login
```

## 8. UI And Styling Rules Already In Code

- Design scaling goes through `useDesignScale`.
- Font scaling is globally disabled in `app/_layout.tsx`.
- The project intentionally removed `lineHeight` from source files because many text nodes were clipped on device.
- Exception policy: avoid reintroducing `lineHeight` unless there is a very specific verified need. For single-line inputs, fix in `AlignedTextInput`, not per screen.
- Cards generally use fixed design sizes and `scaleSize`.
- Many pages rely on `useBottomSafeSpacing` and safe-area insets.

## 9. Model Rendering Performance Notes

Files:

- `components/screens/craft/effect-media-stage.tsx`
- `components/phone-case/phone-case-model-viewer.tsx`

Conservative device definition:

```text
screen width <= 360
or Device.deviceYearClass <= 2020
or Device.totalMemory <= 4GB
```

Behavior:

- Center model uses `performance` render quality on conservative devices.
- Side previews are not rendered/mounted on conservative devices.
- Full-screen and selection effect pages share `EffectMediaStage`, so the behavior applies to both.
- `PhoneCaseModelViewer` throttles render loops and has WebView recovery hooks.

Risk:

- WebView remount improves black-screen recovery but creates a short loading state after returning from full-screen preview.
- Texture application validation must be conservative because GLB mesh names vary.

## 10. Where To Change Common Tasks

### Change app icon/logo

Check:

- `app.json` / `app.config.js`
- `assets/images/icon.png`
- `assets/images/ios-icon.png`
- `assets/images/android-icon-*`
- `assets/images/splash-icon.png`
- `assets/images/keaiji-logo-*`
- About/launch/onboarding screens.

Do not add border radius or borders unless explicitly requested.

### Change effect carousel behavior

Start at:

- `components/screens/craft/effect-media-stage.tsx`
- `features/catalog/effect-media.ts`
- `components/screens/craft/select-effect-screen.tsx`
- `components/screens/craft/effect-model-preview-screen.tsx`

### Change 3D phone case texture behavior

Start at:

- `components/phone-case/phone-case-design-preview.tsx`
- `components/phone-case/phone-case-model-viewer.tsx`
- `components/screens/craft/design-preview-screen.tsx`
- `features/diy-editor/preview-session.ts`

### Change DIY editor behavior

Start at:

- `features/diy-editor/use-diy-editor.ts`
- `components/screens/craft/diy-editor-workspace.tsx`
- `components/diy-editor/diy-editor-canvas.tsx`
- `components/diy-editor/panels/diy-editor-panels.tsx`
- `features/diy-editor/repository.ts`

### Change login behavior

Start at:

- `components/screens/mine/login-screen.tsx`
- `components/screens/mine/phone-login-screen.tsx`
- `components/screens/mine/login-code-screen.tsx`
- `features/account/use-account-profile.ts`
- `features/account/repository.ts`
- `features/wechat/client.ts`
- `features/account/one-tap-client.ts`

### Change order behavior

Start at:

- `components/screens/order/order-confirm-screen.tsx`
- `components/screens/order/order-detail-screen.tsx`
- `components/screens/order/my-orders-screen.tsx`
- `features/order/repository.ts`
- `features/wechat/client.ts`

### Change legal/agreement loading

Start at:

- `components/screens/legal/*`
- `components/screens/legal/legal-document-assets.ts`
- `components/onboarding/privacy-consent-modal.tsx`
- `components/screens/mine/login-screen.tsx`

## 11. Maintenance Warnings

- The working tree may contain broad mechanical changes from global text style cleanup. Do not revert user or prior-agent changes unless explicitly asked.
- `lineHeight` should stay absent unless a screen has a verified need and no better component-level fix.
- `AlignedTextInput` is the central place for single-line input vertical alignment.
- Model WebView issues often manifest as black screens on return/focus; prefer recovery/remount at component boundaries over stacking more WebViews.
- Preview sessions are in-memory. Do not expect `/design-preview` to survive a full app reload with an old sessionId.
- Draft repository code handles local files and AsyncStorage; avoid ad hoc file writes outside it.
- Large images and GLB URLs should be cached/resolved through existing helpers before rendering.
- Auth-sensitive APIs should go through `api/client.ts` and interceptors, not raw fetch.

## 12. Quick File Index

### App route wrappers

- `app/index.tsx`: launch screen.
- `app/(tabs)/home.tsx`: `SelectCraftScreen`.
- `app/(tabs)/hot.tsx`: `HotWorksScreen`.
- `app/(tabs)/mine.tsx`: `MineScreen`.
- Other files under `app/*.tsx`: mostly one-screen wrappers listed in the route table.

### Core screen directories

- `components/screens/craft`: craft, selection, DIY, preview, model request.
- `components/screens/mine`: account center and account-related pages.
- `components/screens/order`: order list/detail/confirm/review/success.
- `components/screens/tabs`: hot works and hot work detail.
- `components/screens/legal`: legal documents and WebView.
- `components/screens/marketing`: welcome gift.

### Core data directories

- `features/catalog`: brands/models/effects/materials.
- `features/diy-editor`: draft/editor/crop/preview/sticker logic.
- `features/account`: auth/profile/address/coupon/invite/feedback/account deletion.
- `features/order`: order records and order actions.
- `features/wechat`: WeChat login/pay.
- `features/app-cache`: model cache, upload, reset signal.
- `api/modules`: typed-ish backend endpoint wrappers.

## 13. Minimal Mental Model

If you only remember one thing:

```text
app routes are thin
  -> components/screens contain page behavior
  -> components/* contain reusable visual pieces
  -> features/* contain business/data state
  -> api/* contains transport

The main product path is:
home workbench
  -> select device
  -> select effect
  -> select material
  -> DIY editor
  -> 3D design preview
  -> order confirm
  -> WeChat pay
  -> order detail/list
```

