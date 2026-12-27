#!/usr/bin/env python3
"""Read-only cutover inventory verifier. Never prints or transfers source text."""
import argparse
import hashlib
import json
import pathlib
import subprocess
import sys

if not __debug__:
    raise SystemExit('Refusing optimized mode; checks must remain active')

MASTER = "TrendOS_MASTER_BOOK.md"
CATALOG = "docs/trendos/book-agent/TRENDOS_CURRENT_SYSTEM_CATALOG.md"

def digest(data):
    return hashlib.sha256(data).hexdigest()

def git_blob(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()

def verify(snapshot, read):
    assert snapshot["authority"] == "OLD_MASTER_ACTIVE_WRITE"
    assert snapshot["final_cutover"] == "NO_GO"
    assert snapshot["body_copied"] is False
    data = {}
    for path, meta in snapshot["files"].items():
        raw = read(path)
        assert len(raw) == meta["bytes"], "size drift " + path
        assert git_blob(raw) == meta["git_blob"], "git blob drift " + path
        assert digest(raw) == meta["sha256"], "sha256 drift " + path
        data[path] = raw
    master, catalog = data[MASTER], data[CATALOG]
    cursor = 0
    ids = set()
    for unit in snapshot["units"]:
        assert unit["id"] not in ids, "duplicate unit"
        ids.add(unit["id"])
        assert cursor == unit["start_byte"], "gap or overlap"
        end = cursor + unit["byte_length"]
        assert end > cursor, "empty unit"
        chunk = master[cursor:end]
        assert len(chunk) == unit["byte_length"]
        assert digest(chunk) == unit["sha256"], "unit digest mismatch"
        assert (chunk in catalog) == unit["exact_catalog_match"], "catalog evidence drift"
        assert chunk.startswith(b"#"), "not heading boundary"
        assert master[:cursor].count(b"\n") + 1 == unit["start_line"]
        cursor = end
    assert cursor == len(master), "uncovered bytes"
    return len(ids), cursor

COPY_IDS = {"M045","M047","M049","M051","M053","M055","M069"}
def verify_copy(snapshot, master, artifact):
    """Exact dry-run receipt copy; only explicitly reviewed receipt units."""
    meta = snapshot["copy_receipt_artifact"]
    assert snapshot["copy_candidate_only"] is True
    assert len(artifact) == meta["bytes"] and digest(artifact) == meta["sha256"]
    included = [u for u in snapshot["units"] if "copy_candidate_offset" in u]
    assert {u["id"] for u in included} == COPY_IDS
    assert len(included) == meta["unit_count"] == len(COPY_IDS)
    cursor = 0
    for u in included:
        assert u["category"] == "RECEIPT_RETAIN"
        assert u["exact_catalog_match"] is False
        assert u["copy_candidate_offset"] == cursor
        assert u["copy_candidate_length"] == u["byte_length"]
        start = u["start_byte"]
        want = master[start:start + u["byte_length"]]
        got = artifact[cursor:cursor + u["byte_length"]]
        assert want.startswith(b"### BOOK-MIGRATION-")
        assert want == got and digest(got) == u["sha256"]
        cursor += u["byte_length"]
    assert cursor == len(artifact), "unverified copy bytes"
    return len(included), cursor

def verify_historical_payloads(snapshot, master, catalog, read_blob):
    """Check the 30 already-migrated original payloads from the seven receipts."""
    proof = snapshot["preserved_payload_verification"]
    assert proof["count"] == 30 and len(proof["results"]) == 30
    assert git_blob(catalog) == proof["catalog_git_blob"]
    ids, hashes = set(), set()
    for row in proof["results"]:
        assert row["id"] not in ids and row["git_blob"] not in hashes
        ids.add(row["id"]); hashes.add(row["git_blob"])
        raw = read_blob(row["git_blob"])
        assert git_blob(raw) == row["git_blob"]
        assert len(raw.decode("utf-8").encode("utf-16-le")) // 2 == row["expected_chars"]
        assert catalog.count(raw) == 1 and master.count(raw) == 0
    return len(ids)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--snapshot", default=str(pathlib.Path(__file__).with_name("BOOK_CUTOVER_INVENTORY_20261227.json")))
    parser.add_argument("--branch", default="agent/trendos-book-audit-v1-20261014")
    args = parser.parse_args()
    snapshot = json.loads(pathlib.Path(args.snapshot).read_text(encoding="utf-8"))
    def git(*argv):
        return subprocess.check_output(["git", *argv], stderr=subprocess.DEVNULL)
    source = snapshot["source_commit"]
    count, size = verify(snapshot, lambda path: git("show", f"{source}:{path}"))
    print(f"PINNED_SOURCE_PARTITION_OK={count} units; {size} bytes")
    if "preserved_payload_verification" in snapshot:
        n = verify_historical_payloads(snapshot, git("show", f"{source}:{MASTER}"), git("show", f"{source}:{CATALOG}"), lambda sha: git("cat-file", "blob", sha))
        print(f"ORIGINAL_HISTORICAL_PAYLOADS_EXACT_ONCE={n}")
    if snapshot.get("copy_candidate_only"):
        artifact = pathlib.Path(args.snapshot).with_name("HISTORICAL_RECEIPTS_EXACT_COPY_CANDIDATE.md").read_bytes()
        copied, copied_bytes = verify_copy(snapshot, git("show", f"{source}:{MASTER}"), artifact)
        print(f"CANDIDATE_ONLY_COPY_EXACT={copied} units; {copied_bytes} bytes")
    try:
        live = git("rev-parse", args.branch).decode().strip()
    except subprocess.CalledProcessError:
        print("BRANCH_REF_MISSING; REFRESH_READ_ONLY; CUTOVER_NO_GO")
        return 2
    if live != source:
        print("SOURCE_HEAD_CHANGED; NEW_SNAPSHOT_REQUIRED; CUTOVER_NO_GO")
        return 2
    print("LOCAL_REF_MATCH_ONLY; REMOTE HEAD, WRITER ACKS AND OWNER POLICY STILL REQUIRED")
    print("CUTOVER_NO_GO")
    return 0
if __name__ == "__main__":
    try:
        sys.exit(main())
    except (AssertionError, OSError, subprocess.CalledProcessError):
        print("VERIFY_FAILED; NO SOURCE DATA PRINTED; CUTOVER_NO_GO")
        sys.exit(2)
