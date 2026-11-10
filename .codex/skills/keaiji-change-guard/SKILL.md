---
name: keaiji-change-guard
description: Implement and review bug fixes, new requirements, refactors, and maintenance changes in the Keaiji/刻爱记 Expo React Native repository with project-specific impact analysis, architecture placement, business-invariant protection, and regression verification. Use whenever Codex changes routes, screens, components, features, API mappings, auth, drafts, DIY editor behavior, 3D/WebView rendering, orders, WeChat Pay, factory TIFF/native modules, assets, build scripts, or project documentation in keaiji_app_hui.
---

# Keaiji Change Guard

Use the repository code as runtime truth and the three current project documents as the maintained project map. Apply this workflow to both bug fixes and new requirements.

## Establish Context

1. Work from the repository root containing `package.json` and `AGENTS.md`.
2. Read `AGENTS.md` completely.
3. Read these current documents before cross-domain work:
   - `docs/项目说明文档.md`
   - `docs/页面与组件分层说明.md`
   - `docs/PROJECT_HANDOFF.md`
4. Treat `helloagents/` as historical context until its dated content is explicitly refreshed. Do not let it override current code or the three documents above.
5. Inspect `git status --short --branch`. Preserve unrelated user changes.
6. Run `scripts/impact-report.sh [base-ref]` to classify changed domains and required regression checks. Omit `base-ref` for working-tree changes.

Read [change-map.md](references/change-map.md) when the task touches more than one domain, changes persistence/API/native/viewer behavior, or has an unclear owner. Read [regression-matrix.md](references/regression-matrix.md) before final verification.

## Analyze Before Editing

For a bug fix:

1. Reproduce or trace the observed failure to the first incorrect state transition, mapping, or render boundary.
2. Identify the owner of that state. Fix the owner instead of adding page-specific copies of the rule.
3. Search all callers and consumers of the changed repository, helper, component, storage field, route param, or native bridge.
4. Record the regression that would have prevented the bug.

For a new requirement:

1. Translate the request into user flow, state changes, persistence/API changes, UI states, failure states, and acceptance checks.
2. Place each part using `docs/页面与组件分层说明.md`.
3. Reuse existing repositories, screen groups, shared components, locks, cache helpers, and route-return helpers.
4. Keep route params lightweight. Persist cross-page product state in the owning feature.

For every change, explicitly identify:

- Owning layer and module.
- Upstream data producer.
- Downstream screens/components/exports/orders.
- Persistence keys or files.
- Generated assets or native boundaries.
- Business invariants and manual regression rows affected.

## Protect Project Invariants

Do not violate these rules:

1. Editor submit saves/export the draft; it does not place or pay for an order.
2. My Designs is derived from paid-order-linked draft IDs, not draft ready status.
3. Pending-payment orders do not qualify for My Designs.
4. Material selection requires an effect selection.
5. A single-layer order needs print image 1; a dual-layer order needs both print images.
6. Visual product/editor changes invalidate stale preview, print, and TIFF output.
7. Each purchase started from a draft creates a new order; resume a pending order only from the order flow. Keep repeat-tap protection.
8. Order history renders its product snapshot, not mutable live draft state.
9. Login guards preserve `returnTo` and auth requests use the configured API client/interceptors.
10. Sheets/modals close before routing or opening another layer.
11. Preview sessions remain memory-only and route params stay small.
12. Viewer source and generated bundle stay synchronized.
13. Expo Go/web retain explicit unavailable or fallback behavior for native-only features.

## Implement In The Owning Layer

- Keep `app/` route files thin.
- Put complete page orchestration in `components/screens/<domain>/`.
- Put reusable business UI in `components/<domain>/`.
- Put domain truth, persistence, and server-to-domain mapping in `features/<domain>/`.
- Put low-level endpoints and transport DTOs in `api/`.
- Put cross-page React behavior in `hooks/` and pure normalization/calculation in `utils/`.
- Wrap native modules through a feature boundary; update iOS, Android, JS, types, and build configuration together.
- When changing `assets/case-3d-viewer/viewer-entry.js`, run `npm run viewer:build` and `npm run viewer:test`, then include the regenerated bundle.
- Do not expose cutout, text, or sticker by changing only the toolbar. Their current UI is intentionally hidden and requires complete workflow regression.

Keep edits narrow. Do not fix unrelated lint warnings or refactor neighboring modules unless the requested change requires it.

## Verify Proportionally

Always run:

```bash
npm run lint
npx tsc --noEmit
```

Then run the affected manual checks from [regression-matrix.md](references/regression-matrix.md). Match the runtime to the feature:

- Expo Go: JS-only layout and non-native flows.
- Dev Client/native build: WeChat, one-tap login, TIFF, native exit, final 3D behavior.
- iOS and Android: native module or platform-specific changes.

For 3D changes, verify first load, switching, full-screen return, app background/foreground, failure retry, textures, and default model. For payment changes, verify unauthenticated return, repeated taps, pending-order reuse, WeChat return, and server status refresh.

If a required runtime cannot be tested, state the exact unverified flow and why. Do not claim lint/type-check proves native or visual behavior.

## Synchronize Documentation

Treat docs/项目说明文档.md, docs/页面与组件分层说明.md, and docs/PROJECT_HANDOFF.md as read-only by default. Edit one of these files only when the user's current request explicitly names it for editing. Reading them for context or changing implementation does not authorize synchronizing them.

Do not append dates, update logs, batch progress, test counts/results, timings, commit/push status, or session handoffs to these files. Record necessary task progress and verification in the relevant specialist document under docs/diy-rebuild/, docs/plans/, or docs/daily-reports/ without duplicating it across documents. Follow this boundary even if historical documentation asks for automatic synchronization.

Synchronize actual implementation contracts when they change:

- API contract: OpenAPI file, `api/modules`, transport types, and feature mapping.
- Viewer source: generated viewer bundle.
- Native capability: iOS/Android/JS/types/build configuration.

## Commit And Push Discipline

When the user asks for a commit or push:

0. Only commit or push when the current user turn explicitly asks for it. Do not treat an earlier "commit", "push", or "改完直接 push" request as a standing rule for later tasks.
1. Stage only the files that belong to the requested change.
2. Use a detailed commit message that makes the bug scope obvious.
3. The commit subject should state the owning domain and the user-visible outcome.
4. The commit body should summarize:
   - affected flows or screens,
   - root cause or first broken boundary,
   - key fix points in the owning layer,
   - validation actually completed,
   - any remaining runtime that still needs device verification.
5. Do not use vague subjects such as `fix: adjust ui` or `fix: bugfix`.
6. Before pushing, verify the staged diff still matches the requested scope and does not include unrelated local changes.

End with a concise change summary, validation results, and any residual risk.
