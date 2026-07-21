# Repository Guidelines

## Project Structure & Module Organization

This is an Expo Router + React Native app for `壳爱记`.

- `app/` contains Expo Router route wrappers and layouts. Keep page logic out of this layer when possible.
- `components/screens/` contains screen composition for craft, order, mine, and onboarding flows.
- `components/` contains reusable UI/business components such as `diy-editor/`, `order/`, `select/`, and `home/`.
- `features/` contains domain state, repositories, APIs, and utilities.
- `hooks/` contains cross-screen React hooks.
- `assets/` contains images, fonts, generated assets, models, and the phone-case viewer bundle.
- `ios/`, `android/`, and `modules/keaiji-exit-app/` contain native code.
- `docs/` contains notes, ADRs, and implementation plans.

## Build, Test, and Development Commands

- `npm install`: install dependencies and run the native patch script.
- `npm run start`: start Expo development server.
- `npm run start:go`: start in Expo Go mode.
- `npm run dev:hot`: start LAN development with simulated WeChat.
- `npm run android` / `npm run ios`: run native builds through Expo.
- `npm run lint`: run Expo ESLint checks.
- `npx tsc --noEmit`: run TypeScript validation without emitting files.
- `npm run viewer:build`: rebuild phone-case WebView viewer assets.
- `npm run brand:generate`: regenerate brand assets.

## Coding Style & Naming Conventions

Use TypeScript and React Native functional components. Follow Expo ESLint rules in `eslint.config.js`. Prefer clear names such as `select-effect-screen.tsx`, `order-ui.tsx`, and `diy-editor-canvas.tsx`. Keep route files thin; place reusable logic in `features/`, shared UI in `components/`, and cross-cutting behavior in `hooks/`.

Use 2-space indentation, focused helpers, and descriptive prop names. Avoid broad rewrites in dirty worktrees; preserve unrelated local changes.

## Testing Guidelines

There is no dedicated test script currently. Before handing off changes, run:

```bash
npm run lint
npx tsc --noEmit
```

For UI changes, verify affected flows on the relevant target: Expo Go, Dev Client, Android, iOS, or WebView viewer. Add screenshots for visual PRs.

## Mandatory Change Workflow

For every user request to fix a bug, repair an issue, add a requirement, add/change a feature, implement a flow, or alter app behavior, load and follow `.codex/skills/keaiji-change-guard/SKILL.md` before analysis or edits. The user does not need to explicitly name the skill. Skip it only when the user explicitly says `禁用 keaiji-change-guard` or `不要使用 keaiji-change-guard`.

Pair that workflow with `.codex/skills/keaiji-simulator-e2e/SKILL.md` by default. Use Computer Use to run the applicable Simulator validation after implementation, including visual evidence for UI changes and the guest/SMS routes for user-flow changes. Skip Simulator only when the user explicitly disables it, the task is documentation/comments only, or the Simulator is objectively unavailable; state the exact skipped check and why.

Do not treat a small diff, passing type checks, or a previous successful Simulator run as a reason to omit the paired workflow. For native/configuration/assets changes, rebuild the development client before Simulator verification; for JS-only changes, use the existing development client and Metro.

## Commit & Pull Request Guidelines

Recent history uses short messages such as `feat: 优化舞台展示效果`. Prefer concise Conventional Commit-style prefixes (`feat:`, `fix:`, `chore:`) followed by a specific Chinese or English summary.

PRs should include the user-facing change, affected screens, validation commands, test device, and screenshots or recordings for layout changes. Link issues or designs when available.

## Security & Configuration Tips

Use `EXPO_PUBLIC_*` variables for app configuration. Do not commit personal tokens, private keys, or local-only credentials. For real-device debugging, avoid `127.0.0.1`; use a LAN IP or real environment URL.
