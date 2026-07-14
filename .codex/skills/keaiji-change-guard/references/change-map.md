# Change Impact Map

Use this reference when ownership or blast radius is not obvious.

## Source Priority

1. Current code and runtime behavior.
2. `docs/项目说明文档.md`, `docs/页面与组件分层说明.md`, `docs/PROJECT_HANDOFF.md`.
3. Current Git history and daily reports.
4. `helloagents/` only as dated historical context.

## Domain Map

| Domain | Producers/owners | Main consumers | High-risk coupling |
| --- | --- | --- | --- |
| Boot/privacy | root layout, LaunchScreen, auth session, launch gates | all routes, legal screens, reset flow | auth readiness, modal return, native exit |
| Home/device | native device info, normalization, catalog, supported-device draft | HomeEntryOverlay, SelectCraftScreen | animation decision, draft creation, model/effect prefetch |
| Catalog/effect/material | API catalog modules, catalog repository, effect media mapping | selection screens, effect stage, draft product | remote field mapping, model cache, low-end performance |
| DIY | draft types/repository/use-diy-editor | editor screens/components, preview, order | FileSystem, AsyncStorage, export invalidation, single/dual mapping |
| 3D preview | preview session, model cache, default model, viewer components | effect/material/design/hot-work/editor previews | WebView lifecycle, generated bundle, GLB mesh/material names |
| Account/auth | auth session/interceptors, account repository, one-tap/WeChat | login, Mine, order login guard | returnTo, token/profile sync, native authorization UI |
| Order/pay | order repository/display status, WeChat client | order confirm/list/detail/success/review, My Designs | scoped cache, product snapshot, repeat pay, server truth |
| Factory TIFF | factory feature/template/native module | order confirmation, draft fields | single/dual print files, native availability, template coordinates |
| Shared UI | UI primitives, sheet queue, safe spacing, design scale | most screens | close timing, safe area, text alignment, global overlays |
| Build/assets | app config, EAS, scripts, viewer/model/brand assets | installed app and native runtime | secrets, generated assets, native rebuild requirements |

## Change Tracing Questions

For state or schema changes:

- Where is the value created, normalized, stored, invalidated, copied, and displayed?
- Is it account-scoped, draft-scoped, order-snapshot-scoped, or memory-only?
- What happens to existing stored values?
- Does cache reset remove it, including module-level decisions?

For API changes:

- Does the OpenAPI DTO change?
- Is the low-level wrapper correct?
- Which feature maps the DTO into domain semantics?
- Are auth, timeout, error normalization, and debug redaction preserved?
- Are mocks/fallbacks still distinguishable from server truth?

For UI changes:

- Is the behavior page-specific or shared?
- Does it affect short screens, 320/360 widths, safe areas, keyboard, or font alignment?
- Does it open a sheet/modal or route while another overlay is active?
- Does loading/error/empty/disabled state keep layout stable?

For viewer changes:

- Is the change in React Native composition, viewer HTML/JS, model asset, or material mapping?
- Must `viewer:build` run?
- Do effect, material, editor preview, design preview, My Designs, order, and hot work share the changed component?
- Are focus/AppState and renderer-process recovery preserved?

For native changes:

- Are iOS, Android, JS wrapper, TypeScript declaration, package metadata, app config, and build flow consistent?
- What is the Expo Go/web behavior?
- Does the feature require a rebuilt Dev Client before testing?

## Sensitive Boundaries

- Do not print or copy Ali one-tap auth codes from `eas.json`.
- Do not add raw tokens, phone numbers, pay payloads, or signed URLs to logs.
- Use `api/debug-log.ts` redaction for diagnostics.
- Do not commit signing files or local environment files.

