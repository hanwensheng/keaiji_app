---
name: phone-case-model-audit
description: Inspect and compare Keaiji phone-case GLB assets against the project's iPhone 17 Pro Max baseline. Use whenever a new phone model, background/foreground design layer, UV, mesh naming, printable area, model orientation, or 3D design preview needs diagnosis, acceptance, or a concise conclusion for product and model artists.
---

# Phone Case Model Audit

Use this skill for read-only GLB diagnosis unless the user explicitly asks to modify an asset or viewer.

## Baseline

Use `assets/models/iphone17promax-clean.glb` as the default compatible baseline. Read [viewer-contract.md](references/viewer-contract.md) before assessing a model.

Run the deterministic audit first:

```powershell
node .codex/skills/phone-case-model-audit/scripts/audit-phone-case-glb.js "<candidate.glb>"
```

The default report is a compact Chinese conclusion for product and model artists. It prints only the pass/fail boundary, relevant layer facts, and the required correction to conserve context tokens.

Pass a supplied 17PM source model when the user wants that exact file as the baseline:

```powershell
node .codex/skills/phone-case-model-audit/scripts/audit-phone-case-glb.js "<candidate.glb>" --baseline "<17PM.glb>"
```

Use the full machine-readable GLB decomposition only when the compact conclusion cannot explain the observed problem:

```powershell
node .codex/skills/phone-case-model-audit/scripts/audit-phone-case-glb.js "<candidate.glb>" --json
```

## Diagnosis Rules

1. Inspect `status` and `issues` before discussing UV or lighting.
2. Treat missing exact `background` or `foreground` mesh names as the first render boundary. The app cannot infer targets from materials or other names.
3. Treat a GLB UV as valid-but-incompatible when it differs from the baseline in a way the viewer does not normalize. Do not call a UV invalid solely because its raw range differs.
4. When a screenshot shows an uncovered region despite valid named layers, inspect indexed triangle coverage of both printable meshes before blaming UV. A texture cannot render where no triangle exists.
5. Compare mesh outline, UV bounds, average normal, and layer separation. Different device dimensions alone are expected and are not a failure.
6. Do not recommend renaming a full phone body or a shell mesh as a shortcut. The printable layers must be independent thin surfaces.

## Output

Read the compact script conclusion before inspecting `--json`. State the first failed boundary in plain Chinese. Keep product-facing output direct:

```text
这个模型没有 background 和 foreground 两个图层。
App 只认这两个名字，找不到就不会贴背景图和前景图。
模型师补好两个完整背面图层后，图片才能显示。
```

For model artists, include only the failing asset facts and the required correction. Mention whether the defect is mesh naming, missing layer, UV compatibility, face coverage, orientation, or layer depth. Do not claim an App bug unless the candidate satisfies this contract and the runtime still fails.
