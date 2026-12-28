# TP-33 — unified durable order lifecycle and integration boundary

## Scope
Continue TP-32 on its isolated draft branch. Use the existing tenant-scoped inbox batch UUID as the canonical order ID, not a new customer-facing system. This is a local, synthetic pilot; no live Meta transport, accounting write, printer, cutter, laminator, laser or robot invocation.

## Implemented and tested
- A single durable order ID links intake, classification, resolved design, versioned review proof, trusted transport receipt, exact customer approval and a pull-only offline print candidate.
- Design attempts reserve monotonically increasing version numbers in SQLite; old files are never overwritten. A delivery receipt must match current order, tenant, peer, proof hash and version. Receipt and approval survive restart. The actual transport remains unconnected.
- Verified inbound reply must reference the exact receipt and match the current version; approval is strict, not inferred from generic praise. Duplicate provider events are idempotent, wrong-peer approval cannot release an order, later changes revoke approval, and an altered print file moves the order to HOLD.
- The offline print candidate returns the approved full-resolution bytes and hash with the existing order ID, tenant, version, product, dimensions and DPI. Preview bytes cannot be substituted. No persistent Ready copy or hardware command is generated; a future adapter needs its own transactional claim/revalidation and device gate.

## Integration contract / ownership (future adapters, not deployed)
| Service | Responsibility | Exchange boundary |
|---|---|---|
| Fokha orchestration | supervise state, exceptions, checkpoints | read order ID + state; no direct writes to devices |
| TrendOS/Whats Agent | inbound verified message, proof receipt, exact approval | tenant + order ID + peer + provider message ID + proof version |
| Matbagy design / Sheets | source asset resolution, render / nesting / preflight | order ID + version + product + physical size + source/print/proof hashes |
| EasyStore | quote, item price, cost, order accounting | tenant + order ID and line ID; idempotent quote/registration; explicit confirmed price, no automatic invoice/payment |
| Local device bridge | production staging, printer/cutter routing, health/status | approved order ID + version + print hash + preflight + operator safety gate; recheck before any machine actuation |
| Future robot | material handling / packing | separate safety-controlled cell and independent state/stop interlocks |

Canonical states: COLLECTING → PROCESSING → DESIGN_PENDING → DESIGNING → REVIEW → AWAITING_APPROVAL → READY. WAIT_DETAILS and HOLD are deliberate exception states. CLOSED is operator-controlled. READY is only a software candidate, not a printed job. Planned production states will remain separate until actual device integration is proven.

## Verification
Run from tools/trend-print: every tests/*.cjs script and python tests/render_job.py. The new order-lifecycle test uses two synthetic customer orders, real Pillow-rendered images, signed mock provider payloads and simulated delivery receipts. An exact reply yields the original 300 DPI print file after restart; wrong peer, duplicate, later change and tampering are covered. No real customer data or service calls.

## Next gate
Read actual TrendOS canonical order API and Matbagy/EasyStore contracts, then implement isolated adapter mapping with contract tests, no duplication of existing engines. Actual access required later: official WhatsApp test number/media proofs with Meta restriction resolved; Connected shop computer, real printer/cutter media and device configuration; verified prices/accounting policy; operator and device safety validation. GitHub draft work does not require new user permissions now.
