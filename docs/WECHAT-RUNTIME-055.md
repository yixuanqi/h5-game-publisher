# V0.5.5 — live original title → gameplay integration checkpoint

UI base 1d5dda0314f95e454d1b391610bca0bc702126f2; Canvas host base 8990651049df1fb09c4b50f88a9b0ffad4768d15; pinned original v46.1 cdb508594cc610733f248ec5d4123a3b9d954981. Keep the red d7 visual CI and main unchanged. This branch adds a separate runtime acceptance workflow, not a replacement or waiver of the four failed pixel gates.

## Implemented

- Stage exact UI modules onto a disposable pinned Canvas framework checkout; bundle the original game unchanged, include the real Taffy WASM and CSS paint plan.
- Paint the live original title screen and the original gameplay `#hud` + `#touch-controls` DOM onto the existing game Canvas.
- Preserve original DOM touch handlers. Start and gameplay hit regions come from live Taffy/CSS layout; no synthetic boot click.
- Paint original text, SVG and box styles, including dashed/dotted borders, fractional border widths, numeric CSS `calc()` transforms and 2D-compatible `translate3d(x,y,0)`.
- Bridge original DOM canvas surfaces through the existing WX DOM-canvas bridge. Dynamic canvas content is blitted on gameplay frames without rebuilding the Taffy layout each frame.
- Keep the original game source unchanged; only the adapter/runtime and its tests are modified.

## Runtime acceptance

Latest successful evidence: [GitHub Actions run 46571118114](https://github.com/yixuanqi/h5-game-publisher/actions/runs/46571118114), commit `a1181cbe99ad4d402d7f3a1f9f2011f5f876ace6`.

The workflow used Chromium Canvas with simulated wx APIs, the real game bundle and real packaged Taffy WASM. Both viewport runs passed:

| Check | 844×390 | 640×360 |
|---|---:|---:|
| Original title start route | pass | pass |
| Original gameplay canvas ready | pass | pass |
| Gameplay callbacks | 30 | 30 |
| Original HUD/touch DOM nodes | 126 | 126 |
| Text nodes painted | 30 | 30 |
| SVG elements painted | 11 | 11 |
| Live HUD canvas commands | 1 | 1 |
| Canvas surface blits | 2 | 2 |
| Visible action buttons pressed/released | pass | pass |
| Joystick direction + release | pass | pass |
| Flask/seal original touch handlers | pass | pass |
| Original save adapter write | 1 | 1 |
| Browser exceptions | 0 | 0 |

The live gameplay roots are `#hud` and `#touch-controls`. The browser probe also verifies hidden controls do not receive touch regions and all registered wx listeners are removed on disposal.

## Explicit remaining gaps

This is a runtime integration checkpoint, **not a release candidate**:

- `officialDevTools: not-run`; the actual WeChat Developer Tools import/build/launch has not been verified.
- `physicalDevice: not-run`; no real phone or tablet has been tested.
- `visualParity: false` and `nativeFontParity: false`; pixel-level comparison against the original H5 and native font/DPR parity remain open.
- The current browser run covers the title start path and the visible gameplay HUD/touch controls, not every menu, settings panel, altar/NPC/dialogue interaction, save/load branch, audio path or a full gameplay session.
- Two original HUD canvas elements are discovered; one is active in this gameplay state and is now painted from its live native surface. The other remains a placeholder in this state.

No game source edits, source archive publication or release claim. Evidence/framework artifacts are marked NOT-RELEASE. The four prior red d7 visual gates remain unchanged and are not waived. Unsupported capabilities continue to fail closed.
