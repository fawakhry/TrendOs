# Zero Google private file status — isolated Worker entry gate (2026-12-27)

Owner asked to finish outstanding Zero Google work. Existing PR314/315 metadata-only private status module is reused, not reconstructed. Original Stage deployed in November was source 6b312288 (PR316), preserved by PR349 with all eleven flags OFF and private R2 binding. Do NOT deploy this candidate or change that live source/config. This is an independent draft on PR311 integration HEAD 0ff6ce9f1dfcc5d9dba319c13bd6a6c553f40009.

## Change
Wire existing metadata-only route into isolated customer-stage/index.mjs, guarded by Stage mode and global Stage flag, exact Origin, no query, independent private status flag (absent and therefore OFF in checked-in configs), HMAC, adjudicated owner IDs, D1 file/draft/item/quarantine join and session recheck. No R2 operations, bytes, names, hashes, keys, preview/download URLs, scanner assertion, tenant data, finance, T12 writes or prod entry. No migrations, flags, Cloudflare settings, Google service or existing accounting changes.

## Tests / limits
Existing actual Request -> handler -> local SQLite fixture now enters via stage.fetch; includes two synthetic users, cross-owner, revoked, invalid/missing quarantine, stage kill switch, missing status flag, untrusted Origin, query rejection, method denial, and no legacy fallback. CI required to establish this code's test result. No live test/workerd remote binding proof and no claim of actual customer migration, production private preview or print release; existing count last proven 0/9 customer actions retired.

Remaining: source review against original deployed Worker witness and latest owner UI; status-specific flag and private Stage owner approval; remote two-user native Stage journey and file quarantine / scanner / R2 byte custody; actual official lossless multi-line T12 single writer; current EasyStore desktop finance ownership and BOOK24 task authority independently reviewed. Never rewrite/rebuild customer master or use old finance authority for posting. PR311 and PR316 remain drafts; no merge or release.
