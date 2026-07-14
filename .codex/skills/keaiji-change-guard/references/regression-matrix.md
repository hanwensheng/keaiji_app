# Regression Matrix

Select every row touched directly or indirectly by the change. Record device/runtime and result.

## Always

- `npm run lint`
- `npx tsc --noEmit`
- Inspect final `git diff` for unrelated changes, generated artifacts, and secrets.

## Boot, Privacy, And Reset

- Cold start with no privacy flag.
- Open service agreement and privacy policy, return, then accept.
- Reject and verify platform exit behavior.
- Cold start with accepted privacy flag.
- Trigger AboutScreen hidden reset and confirm launch/privacy/device-animation state rebuilds.
- Start with valid token and with expired token.

## Home And Device

- Supported native model creates or restores the intended draft.
- Unsupported model opens the correct sheet and registration route.
- Undetected model offers manual selection.
- Recognition animation appears only when intended and dismisses without blocking creation.
- Delete the last pending draft and return to the empty home state.
- Add current-model and other-model drafts; switch tabs rapidly and verify no stale async load wins.
- Verify paid designs and pending drafts remain separated.

## Effect, Material, And 3D Stage

- Open effect selection on first install/cache miss.
- Switch with arrows/swipe and verify center/side media stay aligned.
- Enter and exit full-screen preview at a non-zero index.
- Background and foreground app during model load and after ready.
- Simulate/retry a model failure.
- Verify conservative-device render quality if heuristics changed.
- Confirm material is blocked until effect selection.
- Change effect/material and verify old preview/print/TIFF output is invalidated.

## DIY Editor

- Create and reopen a single-layer draft.
- Create and reopen a dual-layer draft; switch scenes.
- Pick/crop an image and verify the copied draft asset.
- Move, scale proportionally, rotate, flip, change opacity, reorder, hide/lock, undo, and redo.
- Save/back during processing and ensure repeated actions are blocked.
- Submit single-layer output and verify print image 1 and preview.
- Submit dual-layer output and verify both print images and texture mapping.
- Re-enter after submit and confirm persisted elements and assets.
- If hidden tools are touched, test cutout/text/sticker creation, editing, persistence, export, and reload.

## Design Preview

- Remote model URL path.
- Missing model URL with `expectModel` uses the default iPhone 17 Pro Max GLB.
- Flat fallback path when a model is not expected or fails.
- Correct brand/effect/material metadata.
- Single and dual texture mapping.
- Preview session missing/expired behavior.
- WebView recovery after app background/foreground and route focus changes.

## Login And Account

- SMS login and code errors.
- WeChat login and unbound-phone bind path.
- One-tap success, timeout, network failure, authorization close, and fallback login.
- Mine tab guard and order-confirm login return.
- Token expiry redirects once and preserves return intent.
- Logout/account switch does not leak scoped orders/profile.

## Order And Payment

- Order confirmation with and without address.
- Missing print image blocks order with the correct message.
- Repeated pay tap creates one active operation.
- Existing pending order for the same draft is reused.
- WeChat success, cancel, timeout, and return-without-immediate-callback handling.
- Pending-payment countdown and expired display status.
- Pending-shipment refund window/countdown.
- Refund, confirm receipt, review, and delete actions.
- Paid design enters My Designs; pending-payment design does not.
- Order screens keep the original product snapshot after draft changes.

## Factory TIFF

- Native unavailable state in Expo Go/web.
- Single-layer TIFF uses print image 1.
- Dual-layer TIFF uses background print image 1 and foreground print image 2.
- Missing required image fails and persists an actionable error.
- Retry after failure.
- Concurrent calls for one draft share an in-flight job.
- Ready output is reused only for the matching template and current draft output.
- Export/share/copy fallback from order confirmation.
- Verify iOS and Android output dimensions, DPI, CMYK mode, placement, and readability by factory tooling.

## Build And Assets

- Run `npm run viewer:build` after viewer source changes and inspect generated bundle diff.
- Rebuild the Dev Client after native module/plugin/patch changes.
- Verify app icon, splash, launch, About, and adaptive icon when brand assets change.
- Verify Expo Go plugin removal still works when app config changes.
- Keep secrets out of diffs and logs.

