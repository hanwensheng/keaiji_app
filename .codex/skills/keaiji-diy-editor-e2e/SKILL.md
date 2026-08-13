---
name: keaiji-diy-editor-e2e
description: Run complete normal-flow verification for the Keaiji DIY editor on iOS Simulator, covering single-layer and dual-layer design, image selection/cropping, drag, scale, rotation, flip, copy, layer ordering, save, preview, return, and persistence without stress testing.
---

# Keaiji DIY Editor E2E

Use this skill together with `keaiji-change-guard` and `keaiji-simulator-e2e` whenever a request asks to verify or debug the DIY editor. This is a normal-operation regression skill, not a stress or benchmark suite.

## Runtime

- Use `computer-use:computer-use` through `mcp__node_repl__js` for every Simulator interaction.
- Prefer the existing iOS development client plus Metro for JS/UI changes. Rebuild the development client after native permissions, native modules, Expo plugins, or app configuration changes.
- After every action, fetch fresh accessibility state before the next action. Use screenshots for selection bounds, button disabled appearance, layer order, and visual persistence.
- Never complete a real payment. Stop before external payment confirmation.

## Single-Layer Flow

1. Start from a clean or known home state and create/select a supported model.
2. Select an effect and material, then enter DIY with one image only.
3. Open the image tool and verify both `拍摄` and `从手机相册选择` are present; verify camera denial/failure shows a user-facing message and does not crash.
4. Select an album image, complete crop, and verify it is visible inside the editor.
5. Select the layer and perform, one at a time: drag, proportional scale, rotation, horizontal flip, vertical flip, duplicate, bring to front, send to back, move up, and move down where available.
6. Verify the selected layer remains visible after each ordering operation, its selection handles stay attached to it, and no unrelated layer disappears.
7. Tap blank canvas to deselect. Verify the large delete X is disabled and the confirm check is enabled because content exists.
8. Save/confirm once. Verify the overview thumbnail and preview reflect the final position and image without transparency controls or accidental opacity.
9. Re-enter the editor and verify the image, transform, and layer count persist. Return without changes and verify no unnecessary confirmation sheet appears.

## Dual-Layer Flow

1. Create/select a second draft in dual-layer mode.
2. Complete the background scene, then switch to the foreground scene. Verify background layers cannot be edited while foreground is active.
3. Add at least one background and one foreground image, crop both, and verify only the active scene can select or transform its layers.
4. On each scene, run the normal transform set: drag, scale, rotate, flip, duplicate, and available layer ordering.
5. Verify dual-layer opacity controls appear only in dual mode and affect the active scene; single-layer design must not show or apply opacity.
6. Save the background, switch to foreground, save again, then open preview. Verify both textures are present and their positions match the editor.
7. Reopen the draft and switch scenes again. Verify both scene layer lists and transforms persist without flicker, disappearance, lock-up, or crash.

## Layer Sheet Checks

- Open the layer sheet with no selection: no transform/order actions should be shown.
- Select one layer: show only actions valid for the current index; unavailable actions must not leave empty spacing.
- With at least three layers, verify top, bottom, up, and down each changes order exactly once and leaves all layers rendered.
- Duplicate a selected layer, then select the duplicate and delete it. Verify the original remains visible.
- Repeat the same action only after the previous UI update completes; this is normal interaction, not rapid stress tapping.

## Acceptance Gate

Pass only if all of the following hold on both single and dual flows:

- No crash, blank editor, frozen sheet, or unresponsive canvas.
- Dragging works and selection handles remain above the selected image.
- Reordering never hides the operated layer or another layer unexpectedly.
- Disabled X/check states are visibly muted and preserve their circular layout.
- Save and preview use the latest editor state.
- Returning and reopening preserves images, scene, transforms, and layer order.

Record any blocked branch precisely, including missing server data, unavailable device camera, or unavailable external payment. Do not substitute static inspection for Simulator interaction evidence.
