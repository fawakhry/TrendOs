# باشكاتب — Offline operations coordinator candidate (2026-12-28)

**Candidate only** on Trend Print PR #360. Not deployed; no actual TrendOS data,
WhatsApp media, customer identifiers, design dispatch, file exports, messages,
printer operations, platform writes, status changes, or real receipts were used.
The existing signed queue, supervisor, role ledger, platform and specialist roles
remain untouched. Saddam can call this independent coordinator as a proposal
planner once a trusted local adapter can supply the verified data.

## Responsibility

- باشكاتب validates the authoritative current TrendOS snapshot and exact
  tenant/account/customer ID/chat ID/order ID/version binding. Customer display
  name, WhatsApp group title, sender phone alone and raw text never establish
  attachment ownership. Ambiguous or unavailable records are HOLD, not guessed.
- Verify a complete explicit source list; actual reopened verified byte metadata,
  positive size, SHA-256, source message ID and role must match. A cross-order,
  new/unbound, missing, zero-byte, conflicting duplicate or extra asset means HOLD.
- Verified direct-print requests go to the existing سعدون role; DTF to دفاش;
  creative work to the existing design role, ordinary ChatGPT new chat only.
  Their proposal-only controls and authorization gates are preserved. In particular
  DTF still requires verified per-order owner command and group; Saadoun still
  requires its approved group scope. No invented authorization or alias allowlist.
  HOLD specialist previews may include legitimate draft work for owner review,
  but these are not claimable executions.
- Existing design/approval, in-production and finished orders do not auto-dispatch.
  Verified shop completion suppresses repeat preparation, never means physically
  printed, delivered or paid. Partial completion needs reconciliation.
- Per-order private folder proposal includes tenant/customer identity hashes
  and exact order/version, with explicit source manifest. This **does not create
  a Downloads folder or copy a file**. A future trusted local adapter must map the
  verified customer label privately, sanitize and verify the destination path,
  preserve original files and record byte-copy receipts. Never commit actual
  customer names, phone numbers, chat IDs, artwork, manifests or ledger databases.
- Batch isolation holds conflicting duplicate order/version contexts without
  blocking unrelated valid orders; exact duplicates produce one proposal.
- Independent local SQLite handoff ledger (explicit private root outside any Git
  checkout, or synthetic :memory:) provides atomic unique claims. A claim is
  not execution; a verified matching specialist handoff-acceptance receipt is
  not completion/approval, printing, delivery or payment. Conflicting/repeated
  receipts and other order versions fail closed; reconcile uncertain claims or
  previous versions with the operator before a retry. No automatic release/expiry.

## Entry points and synthetic proof

```js
const {run, planBatch}=require('./bashkateb.cjs');
const {openBashkatebLedger}=require('./bashkateb-ledger.cjs');
// const proposal=run(verifiedPrivateContext);
// If eligible, call ledger.claim(proposal,{claimId}) in a private ledger,
// then only a separate authorized adapter can act/record its matching receipt.
```

Base inspected and exercised: 29d14f3f2f125a591a314be5482bec1e884f8cfe.
The nine new test groups cover real existing DTF/Saadoun/design delegate
proposals, exact identity and similar display names, wrong group/order/version/
digest and missing/extra attachments, duplicate and conflicting input, incomplete
authorization/specs/revisions, completion markers, batch isolation, private
manifest tampering, durable reopened receipt ledger and tenant separation.

Executed together with the existing platform/Saadoun/DTF/design test files:
**66/66 synthetic tests passed**. Command (from agents directory):
```
node --test tests/bashkateb.test.cjs tests/platform.test.cjs tests/saadoun.test.cjs tests/dtf.test.cjs tests/design.test.cjs
```

## NO-GO to live use

Current actual authenticated platform access, WhatsApp-to-order identity resolver,
client-approved copy path and verified media adapter, durable execution adapters,
regular ChatGPT UI handoff, and real receipt reconciliation remain unverified;
no production deployment or live execution authorized by these tests. Existing
named-boss responsibility is separate from the ongoing platform read-only review;
synthetic work must not be reported as actual customer orders prepared.
