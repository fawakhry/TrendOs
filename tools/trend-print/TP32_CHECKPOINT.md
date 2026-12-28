# TP-32 — actual offline design proof and production preparation

## Scope
First step toward a print-shop agent that understands work, handles customer service, designs and prepares print jobs. Future machine adapters will operate through local safety-controlled systems. No printer, cutter, laminator, robot, WhatsApp send, or production connection is implemented or enabled in this checkpoint.

## Implemented
- DESIGN_PENDING batches can now be claimed by a second local worker. A new message invalidates any current claim; interrupted design steps go to HOLD without automatic side effects.
- Trusted adapter resolves the exact incoming media IDs into local original-file records, explicit print roles and verified caption/layout. Reference/ambiguous images or mismatched source hashes go to HOLD. A resolver is required; actual WhatsApp media fetch is not configured.
- Pillow renderer supports simple 20×9 and 21×9 mugs, plus 1–9-photo collages at listed sizes. No generated or redrawn faces, aspect distortion or cropping. Outputs exact 300 DPI RGB PNG; low effective source resolution, unsupported profiles/formats/layouts/font coverage, unverified captions and unsupported products stop for review.
- Watermarked, downsized JPEG proof and full-resolution PNG are stored separately under Review/tenant/item/version with source, proof and print SHA-256, never in Ready. Existing version is not overwritten.
- An eventual device adapter must consume only an approved exact file/version, apply independent preflight and operator safety gates, report device health and support stop/recovery. Planning for automatic feeding, cutting, laminating and packing is separate; first prove each isolated operation with trained operator, guards, interlocks and safe stop. No unattended equipment activation.

## Verification
20 offline Node scripts plus one Python renderer test pass. The pipeline receives signed synthetic messages, persists and classifies a mug request, resolves a synthetic original, renders an actual 2362×1063 PNG with 300 DPI metadata and independent stamped JPEG proof, verifies source and output hashes and keeps the result in REVIEW (approval null). The 250-DPI effective input guard rejects an insufficient source. The visible sample was checked for readable Arabic and Latin watermark. Dependencies: Node with node:sqlite; Python 3 + Pillow/RAQM + fontTools and suitable installed fonts. Test environment only; no physical printer or live media.

## Next
Implement an authorized original-media downloader, controlled visual analyzer role verification, explicit proof/version transport adapter, durable approval/Ready/Hold state and local dashboard. Wire device-specific print/cut adapters only after hardware protocol and actual device safety/operating constraints are confirmed. Pricing and customer messaging remain guarded until trusted product/pricing sources and approved response policies are connected.
