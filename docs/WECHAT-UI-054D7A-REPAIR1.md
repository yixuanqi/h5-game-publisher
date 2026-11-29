# Repair-only checkpoint — V0.5.4d7a-repair1
Base fc6ccfa26681213c21de69c7a2bf19c326141f5a; run 46204816847 failed five steps. 112 unit tests passed but complete CI failed.
- d7 audit had duplicate catch/finally from string-based assembly and incorrect layout import paths; remove duplicate finalizer, resolve all five imports to ui-layout, preserve strict visual gate.
- Preflight node --check for every JS module and test before existing workflow steps.
- d6b now executes 16 frames but six exceed 1% bad ratio (1.109375%, 1.39375%, 1.4078125% at 250/475/900 ms in each viewport); actual screenshot analysis isolates crest edge differences. Local independent Canvas replay of recorded commands reproduced these failures; pre-rasterizing the crest improves 250/900 ms but worsens 475 ms. No speculative rasterization fix committed.
- d5b first filter case mean 0.93104 vs 0.6. Keep gate.
- d4a and d4b default LCD gates fail (5.946875% / 6.359375%). Both grayscale diagnostics pass all four samples; d4b zero bad pixels, max 8. Keep default gates and diagnostics separate; no threshold changes.
- No feature stage advance or production claim. Local syntax precheck uses V8 parser of adjusted module body; dependency paths checked against tracked tree. Real full node --check, module execution and WASM/browser tests remain CI verification. Source and main unchanged.
