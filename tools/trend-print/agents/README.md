# TP-41 — صدام مدير الإيجنتات / four specialists, proposal-only V1

Run offline, Node 24+ (built-ins; no model/API credentials, customer sends, device or platform writes). Existing signed intake queue and daily-workflow planner remain authoritative; this directory adds policy roles and a supervisor, not another intake provider. **Not live deployment.** Do not run the older local creative renderer for new orders under this policy.

| Specialist | Marker | Responsibility |
| -- | -- | -- |
| WhatsApp | 👀 | intake/dedup, classify, exact price only from approved rules, factual status, route known work |
| TrendOS | 🧾 | verified order identity/status, duplicate-check create proposal, guarded transitions |
| Design handoff | 🎨 | new ordinary ChatGPT chat only, complete brief, exact original/reference asset IDs, owner proof review |
| Print prep | 🖨️ | existing TP34 planner + Matbagy Sheets proposals, exact dimensions, Hold and rollover |

The owner may supply new facts; the authenticated supervisor adapter updates a private versioned rulebook, never from customer messages. Do not commit real customer identifiers, images, private rates, credentials or rulebook revisions. The example is fictional. The live source of each fact must be verified. All actions are **PROPOSAL_ONLY**, and the local runtime needs an adapter for safe execution, transport and actual receipts. The dedicated monitor is a separate, experimental read-only Chrome component, not an instant wake channel to ChatGPT.

`node --test tests/*.test.cjs` from this directory exercises every role and the supervisor. `node cli.cjs synthetic-order.json rules.example.json` renders proposals using a fictional example; real operator rulebook must be outside the repo and loaded explicitly. The queue adapter `makeQueuePreparer({resolveVerifiedContext,rulebook})` requires trusted tenant/phone/peer/batch binding to a verified order snapshot and returns HOLD + proposals; it cannot auto-render or send. Existing queue can invoke it as a preparation function in an isolated test.

Reaction markers are order-specific. One WhatsApp account may replace its previous visible reaction rather than accumulating four, so the separate SQLite ledger records each specialist's verified progress. `ROLE_CLAIMED` signals work underway, `ROLE_COMPLETED` requires actual verified work, not a proposal. 👍 is proposed only after verified work-complete receipt from the operator or verified platform and every required role completed, for the same target message. It is never a payment/delivery marker. No reactions are sent in V1. Owner reviews proof first, customer approval must bind latest proof, no automatic printing. For future live execution, require dedicated device, tested current exact adapters, tenant isolation, durable acknowledgement/idempotency and approved routine reply policy. Do not claim live real-time operation based on this offline test.

## Guidance received 27 Dec
- Roles act only on their own assigned parts, same order ID.
- Known, confirmed routine answers may eventually be sent under the owner's policy after execution and safety checks; uncertain prices, designs/proof or other exceptions go to the owner. No paid services.
- Creative work exclusively ordinary ChatGPT, not Codex. Existing Matbagy Sheets can arrange already supplied images without changing them.
- Internal per-role stages and final shop 👍 after work is completed only. Proof, print and delivery have separate evidence.
