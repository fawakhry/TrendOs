# TP-34 — daily shop folders, carryover, layout planning

User's exact workflow explained on 27 Dec Cairo time. One day folder named DD-MM-YYYY by Cairo business date. Inside:
- فوتو / طباعة, تابلوهات, لامينيشن (print + lamination).
- ديجيتال / استيكر (A3 297×420 mm), كوشيه (320×480 mm), Print and Cut (roll + Skycut, paired print/cut files and registration/calibration required).
- سبلميشن / طباعة (paper print only), مكبس (in-house pressed goods, including mugs, chains and garments).
- DTF (600×1000 mm segments for RIP).
Every leaf has XX and Hold. Existing manually named تم الانتهاء is also recognized as completed. The user clarified ALL unfinished work outside XX/تم الانتهاء, including awaiting customer, carries forward in the same section. Approval state is preserved, not inferred from location. Pending work stays visibly separate in Hold. A single order ID follows every job.

## Candidate implementation
- Explicitly isolated sandbox with Arabic folders and tracked order manifests, Cairo day, same-volume move (not copy, no overwrite), restart/idempotent rollover, both completion aliases. Unknown legacy files are reported intact for classification before live migration. No user folder has been changed.
- TP-33 approved print candidate can be staged as actual full-resolution bytes; first-time unapproved jobs get Hold metadata only. Recheck exact approval/version/hash on stage/rollover; revoke by moving to Hold. Manual completion is tested, never auto-print. Previous revoked files remain Hold pending review; no automatic overwrites.
- A3, couché and DTF sheet sizes are explicit. Nonrotating shelf planner uses integer mm and explicit margins/gaps, preserves incoming order, emits numbered DTF 60×100 parts, reports oversize and utilization; this is geometry planning, not a rendered RIP/cut file. Existing Matbagy nesting engine should be adapted before production.
- Digital roll Print and Cut stays Hold until paired aggregate and calibration available. Sticker/couché/DTF stay Hold until actual approved aggregate output. Queue sorts fly/urgent/overdue/ordinary, then due time; exception summary flags approaching deadlines, late, waiting customer, review required. No external alerts yet.

## Verification
New daily-workflow test covers actual disposable directories, ready/hold rollover to next day, XX/manual done alias, repeat, tamper/revocation, same-day approval promotion, unregistered legacy file preserved, exact sheet dimensions, geometry bounds/no overlap, oversized item Hold, priorities and due reminders. Extended order-lifecycle test stages the actual approved TP-33 print and retracts it on hash mismatch. Run offline tests from tools/trend-print. No existing real data, live messages, external accounting, printer/cutter, or machine commands.

## Next gate
Connect daily queue to existing Matbagy Sheets/nesting, print-cut preflight and local dashboard, retain the actual shop layout and validate with read-only PC folder inventory before migration. Automatic live rollover/notification worker only after device folder and operating policy confirmed. The test adapter requires serialized calls; a live system must add locking, durable release/revocation and restart reconciliation. A label/QR for the order ID may be printed outside customer artwork after exact label format confirmed.
