# TP-31 — durable automatic intake (local candidate only)

## Implemented
- Signed Cloud API test envelope passes through the existing verification boundary into a scoped SQLite inbox. Message IDs deduplicate; peer and tenant accounts are separate.
- An automatic local worker polls pending batches after 30 seconds without new messages; classification uses the existing Trend Print product classifier.
- Missing size or source photo becomes WAIT_DETAILS with a suggested response (not actually sent). A narrow, unambiguous later size-only/image-only message can resume the same batch. Unclear reference, unsupported product, complaint, revision, cancellation, old proof reply and conflicting events remain HOLD or require explicit item routing.
- Clear orders reach DESIGN_PENDING with exact message/media IDs, product and size. All media roles remain unresolved until authorized asset retrieval/analyzer. No fake image or finished artwork is generated.
- Processing claims have unique tokens. If a new message arrives during preparation, an old result cannot complete. Single-worker startup recovery sends interrupted claims to HOLD rather than automatically repeating uncertain operations.
- Scoped operator actions can requeue or close reviewed batches. They are not exposed on a live server.

## Verification
19 offline Node test scripts pass, including tests/inbox-queue.cjs, which uses signed synthetic inputs, a disposable SQLite database, process restart, two different peers, duplicate events, late details, a stale claim, and a real scheduled local worker. No customer data, Meta request, paid AI call, proof send, actual rendering, or production print path.

## Next
A verified test number and approved transport adapter must be connected. Add authorized original-media retrieval, verify image assets against the current source, invoke existing Trend Print design motor, render separate print and review proof bytes, persist exact proof/approval version, then integrate transactional Ready/Hold spool and controlled preview sending. Persist consent, budget, and state before any production operation. Never migrate or disconnect the production phone or delete chats.
