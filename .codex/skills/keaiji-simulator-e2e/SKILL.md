---
name: keaiji-simulator-e2e
description: Run end-to-end Keaiji iOS Simulator tests with Computer Use whenever the user asks to test in a simulator, including guest and SMS-login flows, interactive verification, evidence, and fixes.
---

# Keaiji Simulator E2E

Use this skill whenever the user says `模拟器测试`, `虚拟机测试`, `在模拟器验证`, `启动模拟器`, or asks Codex to operate the simulator.

## Default Dual-Platform Setup

Unless the user explicitly requests one platform only, prepare both simulators:

1. Boot the iOS Simulator and use the existing iPhone development client.
2. Boot the Android AVD `codex_api34_arm` with the local Android SDK emulator.
3. Keep any connected physical Android device out of automated testing unless the user explicitly names that device. If multiple ADB devices are available, use `-s <emulator-serial>` for every Android command.
4. For JS/UI changes, share one Metro server and open the development client on both platforms. Do not build a release package.
5. Capture a direct UI check on both platforms for the changed screen. When a platform cannot reach the same backend state, record that platform as blocked instead of treating iOS as evidence for Android.

Recommended Android setup:

```bash
$HOME/Library/Android/sdk/emulator/emulator -avd codex_api34_arm -no-snapshot -netdelay none -netspeed full
$HOME/Library/Android/sdk/platform-tools/adb devices -l
```

Start the AVD as a background process and wait until `emulator-<port> device` appears before opening the app. Use `$HOME/Library/Android/sdk/platform-tools/adb -s <emulator-serial> ...` when a physical device is also connected.

## Required Tooling

1. Use `computer-use:computer-use` through `mcp__node_repl__js` for all Simulator UI interaction. Do not substitute screenshots, `simctl`, or static review for interaction tests.
2. Ensure Maestro is available at `$HOME/.maestro/bin/maestro`; use `npm run test:simulator:home` as the initial smoke check when appropriate.
3. Use the booted iPhone Simulator. Apply the build decision below before every simulator test; do not default to `ios:local:simulator`.

## Build Decision

1. **JS/UI/domain-only change**: `.ts`, `.tsx`, JS bundle source, styles, screens, features, routing, or non-bundled text/assets. Start Metro with `npm run ios:dev`; use `npm run ios:dev:clear` only if cache behavior is under test. Confirm the booted Simulator is running the development client and verify the change through Computer Use. Do not make a Release EAS build.
2. **First JS/UI test on a Simulator without a development client**: run `npm run ios:dev:client` once, then start `npm run ios:dev`. This is the only initial native build needed for subsequent hot reload tests.
3. **Native/configuration/bundled change**: use `npm run ios:dev:client` when modifying `ios/`, `android/`, `modules/`, native plugins, `app.config.*`, native dependencies, permissions, Expo prebuild output, or assets embedded in the native binary. Restart Metro afterwards for JS changes.
4. **Release-only validation**: use `npm run ios:local:simulator` only when the user explicitly requests a local Release/final package, when validating Release asset bundling, or when the behavior differs between development and Release. Install the produced archive before claiming a Release check passed.
5. **Existing build**: if a relevant build or Metro process is already active, inspect it before starting another one. Reuse it when it matches the current source and target; do not run concurrent EAS/Xcode builds.

## Mandatory Flows

Run both routes from a clean app state whenever the request covers an end-to-end flow:

1. Guest route: enter the product/order flow without authentication; verify the login guard preserves the intended destination and back navigation.
2. SMS route: log in with phone `13100000001` and code `111111`; verify the return destination and page parameters are preserved.

For order flows, verify address validation, order confirmation, loading locks, return/side-swipe behavior, pending payment handling, and success return. Never complete a real financial payment; stop before the final external payment confirmation.

## Execution Rules

1. Inspect fresh accessibility state after every UI action; never reuse stale element indices.
2. Use screenshots to validate visual changes such as 3D brightness, button width, and layout.
3. If a flow needs unavailable server data, record the exact missing state, create only approved local test data, or continue with all reachable branches. Do not claim that branch passed.
4. When a failure is found, identify its owning module, fix it, rebuild, and rerun the affected path before reporting success.
5. Give progress updates during multi-step testing and a final matrix of passed, failed, and blocked cases.

## Completion Gate

Do not say simulator testing is complete until both guest and SMS routes have been operated through all reachable steps and each requested behavior has direct UI evidence. Static checks supplement but never replace this gate.
