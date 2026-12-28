# TP-42 — Face-safe full-bleed print arrangement (2026-12-28 Cairo)

Owner's rule: fill each requested physical photo size without white margins, distortion, or clipping any face. Preserve original source and use normal print layout tooling; no generated facial features. If impossible, intact foreground with a source-colored nonwhite blurred background only when explicitly allowed, or Hold.

## Implemented proposal (not production)
- `roles/face-safe-crop.cjs`: fixed-aspect cover geometry, padded union of all reviewed faces, closest legal centered crop; exact source hash and oriented pixel geometry. Unverified/no detections alone are not evidence of no face. Human-confirmed no-face and safe subject edges may permit center crop. Explicit opt-in source-blur fallback protects the entire foreground.
- `roles/print.cjs`: explicit per-order `imageFitPolicy:'face_safe_fill'` for photo/digital couche; derived outputs remain Hold and require visual/operator QC, including individual photo output. Already approved proof, Print & Cut and DTF not recropped automatically.
- `tests/face-safe-crop.test.cjs`: 13 new pure scenarios, and 15 existing print role tests unchanged: **28/28 passed** on actual TP34 planner. Source verified on GitHub against tested files.
- No automated face detector/rendering adapter shipped in this candidate; actual operator-assisted geometry review and JPG-to-PDF preparation separately demonstrated on the shop's authorized local files, preserving originals and physical size. Private photos, customer names, exact geometry and outputs remain outside GitHub.
- Next: wire trusted local detection + visual review metadata and Matbagy Sheets rendering adapter; verify preview and output on a dedicated device; approval and actual printer action remain operator controlled.
- No live platform changes, production deployment, automated messages, payments or print machine command.
