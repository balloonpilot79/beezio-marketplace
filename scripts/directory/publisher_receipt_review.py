"""Isolated fixture-only receipt adapter for the existing rollout boundary.

Never instantiate from production CLI, runner or a real provider. This is a
review of call ordering and immutable candidate assembly, not capacity approval.
"""
from pathlib import Path
import json
import re
import tempfile
from incremental_public_mirror import (
    capture_publish, capture_global, digest, inventory_towns, new_output,
    read_sealed, write_record,
)
from incremental_rollout_candidate import prepare_candidate, utc, require, ReviewHold
from pack_public_mirror import scope, pack, MAX_FILES, MAX_SHARD
from markets import VINTAGE

MAX_BATCH = 3
MAX_DAY = 36
CATALOG_PATH = re.compile(r"/(?:store|product)/[a-zA-Z0-9][a-zA-Z0-9_.-]{0,180}")

def exact_index(files, towns):
    """Root + each state shard must describe exactly the mirrored municipalities."""
    root = json.loads(files["site-index/manifest.json"])
    states = root.get("states")
    require(root.get("schema") == 1 and isinstance(states, dict), "invalid-root-index")
    seen = set()
    for state, count in states.items():
        require(isinstance(state, str) and re.fullmatch("[A-Z]{2}", state)
                and type(count) is int and count > 0, "invalid-state-index-count")
        shard = json.loads(files[f"site-index-state-{state.lower()}/manifest.json"])
        rows = shard.get("towns")
        require(shard.get("schema") == 1 and shard.get("state") == state
                and isinstance(rows, list) and len(rows) == count, "invalid-state-index")
        for row in rows:
            require(isinstance(row, list) and len(row) == 2
                    and all(isinstance(v, str) for v in row), "invalid-index-town")
            slug = row[0] + "-" + state.lower()
            require(slug not in seen and slug in towns, "duplicate-or-unmirrored-index-town")
            seen.add(slug)
    require(seen == set(towns), "index-mirror-coverage-mismatch")
    return len(states)

def check_catalog(path, expected, now):
    """Separate authorized SEO path receipt. Do not fetch source or copy to directory."""
    path = Path(path)
    require(path.is_file() and not path.is_symlink() and path.stat().st_size <= 128 * 1024,
            "invalid-catalog-receipt")
    raw = path.read_bytes()
    require(digest(raw) == expected, "catalog-receipt-sha-changed")
    doc = json.loads(raw)
    paths = doc.get("paths")
    require(doc.get("schema") == 1 and doc.get("source") == "https://beezio.co/sitemap.xml"
            and re.fullmatch("[a-f0-9]{64}", doc.get("sourceSha256", ""))
            and isinstance(paths, list)
            and all(isinstance(p, str) and CATALOG_PATH.fullmatch(p) for p in paths)
            and len(paths) == len(set(paths)), "invalid-catalog-receipt")
    require(utc(doc["verifiedAt"]) <= now < utc(doc["expiresAt"]), "catalog-receipt-expired")
    return {"sha256": expected, "stores": sum(p.startswith("/store/") for p in paths),
            "products": sum(p.startswith("/product/") for p in paths)}

def verify_packed_mirror(previous, summary):
    """Recreate compact encoding offline and compare every packed file hash."""
    previous = Path(previous)
    def hashes(root):
        out = {}
        for p in root.rglob("*"):
            require(not p.is_symlink(), "unsafe-packed-path")
            if p.is_file():
                require(p.stat().st_size <= MAX_SHARD and len(out) < MAX_FILES,
                        "packed-file-limit")
                out[p.relative_to(root).as_posix()] = digest(p.read_bytes())
        return out
    with tempfile.TemporaryDirectory() as temp:
        rebuilt = Path(temp) / "mirror"
        require(pack(previous / "public/v1", rebuilt) == summary, "prior-packed-summary-changed")
        require(hashes(previous / "mirror") == hashes(rebuilt), "prior-packed-shard-changed")
    return summary

class FixtureReceiptObserver:
    """One local attempt ledger, actual rollout outcomes, separate terminal capture.

    A publisher exception is never retried. An upstream success with a missing
    mirror receipt is not converted to a provider failure; entire candidate holds.
    This class isn't production-compatible storage admission and cannot authorize
    upstream reads/writes. The caller's existing transport must be a fixture.
    """
    def __init__(self, storage, previous, catalog, work, *, inventory_sha,
                 mirror_index_sha, catalog_sha, observed_at, attempted_today_before,
                 fixture_review=False):
        require(fixture_review is True, "fixture-review-required")
        self.storage = storage
        self.require_fixture_storage(storage)
        self.previous, self.catalog, self.work = map(Path, (previous, catalog, work))
        self.now = utc(observed_at)
        require(type(attempted_today_before) is int and 0 <= attempted_today_before <= MAX_DAY,
                "invalid-day-ledger")
        self.before = attempted_today_before
        self.catalog_sha = catalog_sha
        self.catalog_proof = check_catalog(self.catalog, catalog_sha, self.now)
        self.inventory_sha, self.mirror_index_sha = inventory_sha, mirror_index_sha
        self.prior, self.prior_files = self._prior()
        self.sequence = self.prior["last_sequence"]
        self.selected = None
        self.attempts, self.captures, self.called = [], {}, set()
        self.completed = False
        self.terminal_called = False

    def require_fixture_storage(self, storage):
        require(storage is self.storage and getattr(storage, "fixture_review_only", False) is True,
                "non-fixture-provider-forbidden")

    def _prior(self):
        require(not self.previous.is_symlink() and
                digest((self.previous / "inventory.json").read_bytes()) == self.inventory_sha and
                digest((self.previous / "mirror/index.json").read_bytes()) == self.mirror_index_sha,
                "prior-generation-sha-changed")
        meta, files = read_sealed(self.previous, "inventory")
        require(meta["towns"] == inventory_towns(files), "prior-inventory-mismatch")
        exact_index(files, meta["towns"])
        verify_packed_mirror(self.previous, meta["mirror"])
        return meta, files

    def start(self, places, selected):
        require(self.selected is None and isinstance(selected, list)
                and 1 <= len(selected) <= MAX_BATCH
                and len(selected) == len(set(selected))
                and all(g in places and re.fullmatch("[0-9]{7}", g) for g in selected),
                "invalid-or-duplicate-selection")
        require(self.before + len(selected) <= MAX_DAY, "daily-attempt-limit")
        # Exclusive durable local reservation before the first selected publish.
        # Any crash or unclear outcome leaves this path occupied, never retries.
        with new_output(self.work) as temp:
            (temp / "receipts").mkdir()
            write_record(temp, "reservation", {
                "schema": 1, "fixture_review": True,
                "utc_day": self.now.date().isoformat(), "observed_at": self.now.isoformat(),
                "prior_inventory_sha256": self.inventory_sha,
                "catalog_sha256": self.catalog_sha, "selected": selected,
                "attempted_today_before": self.before, "reserved_attempts": len(selected),
                "attempted_upper_after": self.before + len(selected), "day_limit": MAX_DAY,
            })
            write_record(temp, "registry", {"vintage": VINTAGE,
                "places": [{"geoid": g, **places[g]} for g in selected]})
        self.selected = list(selected)

    def publish(self, operation, snapshot, storage, **kwargs):
        self.require_fixture_storage(storage)
        market = snapshot[0]
        geoid = market["geoid"]
        require(self.selected is not None and geoid in self.selected and geoid not in self.called
                and not self.completed, "unexpected-or-duplicate-publisher-call")
        self.called.add(geoid)
        self.sequence += 1
        name = f"receipt-{self.sequence}"
        # Existing publisher runs exactly once with the transparent transport
        # wrapper. Never make an additional GET to complete a missing capture.
        outcome = capture_publish(operation, snapshot, storage, self.work / "receipts" / name,
                                  self.sequence, **kwargs)
        self.captures[geoid] = {"market": dict(market), "receipt": name, "outcome": outcome}

    def record(self, geoid, error):
        require(self.selected is not None and geoid in self.selected
                and geoid not in {a["geoid"] for a in self.attempts},
                "unknown-or-duplicate-attempt-completion")
        if error is not None:
            self.attempts.append({"geoid": geoid, "outcome": "failed",
                                  "reason": "provider-failure" if geoid in self.called else "source-unavailable"})
            return
        capture = self.captures.get(geoid)
        if capture is None or capture["outcome"].get("held"):
            self.attempts.append({"geoid": geoid, "outcome": "failed", "reason": "missing-capture"})
            return
        self.attempts.append({"geoid": geoid, "outcome": "captured", "market": capture["market"],
                              "receipt": capture["receipt"]})

    def finish_rollout(self, failures):
        require(not self.completed and self.selected is not None and
                set(self.selected) == {a["geoid"] for a in self.attempts}
                and len(self.selected) == len(self.attempts), "incomplete-rollout-outcomes")
        self.completed = True
        write_record(self.work, "rollout-outcomes", {
            "schema": 1, "selected": self.selected, "attempts": self.attempts,
            "publisher_failures": failures, "production_authorized": False,
        })

    def finalize(self, terminal_operation, storage, destination):
        """Call the independent existing index job exactly once; never publish a candidate."""
        self.require_fixture_storage(storage)
        require(self.completed and not self.terminal_called, "incomplete-or-repeated-finalization")
        self.terminal_called = True
        gate = None
        # A failed/incomplete receipt can leave newly published directory data
        # upstream. The complete local candidate is held, not partially promoted.
        if any(a["outcome"] != "captured" for a in self.attempts):
            gate = "rollout-or-capture-incomplete"
        else:
            try:
                self._prior()
                check_catalog(self.catalog, self.catalog_sha, self.now)
            except (OSError, ValueError, KeyError, TypeError) as e:
                gate = str(e) if isinstance(e, ReviewHold) else "invalid-prior-or-catalog"
            if not gate:
                self.sequence += 1
                terminal = f"receipt-{self.sequence}"
                try:
                    capture_global(terminal_operation, storage, self.work / "receipts" / terminal, self.sequence)
                except (OSError, ValueError, KeyError, TypeError, RuntimeError):
                    gate = "terminal-index-capture-incomplete"
        # Independent prior and catalog hashes are checked again; no copy from
        # the SEO catalog into the directory, and no origin reads.
        report = {
            "schema": 1, "production_authorized": False, "status": "held",
            "prior_inventory_sha256": self.inventory_sha, "prior_mirror_index_sha256": self.mirror_index_sha,
            "catalog": self.catalog_proof, "selected": self.selected, "attempts": self.attempts,
            "network_reads_added": 0, "daily_attempt_limit": MAX_DAY,
            "attempted_today_upper": self.before + len(self.selected),
        }
        with new_output(Path(destination)) as temp:
            if not gate:
                try:
                    prior, prior_files = self._prior()
                    check_catalog(self.catalog, self.catalog_sha, self.now)
                    write_record(self.work, "batch", {
                        "schema": 1, "mode": "fixture-review", "observed_at": self.now.isoformat(),
                        "utc_day": self.now.date().isoformat(), "attempted_today_before": self.before,
                        "verified_new_today_before": 0, "attempts": self.attempts, "global_receipt": terminal,
                    })
                    candidate = temp / "verified-candidate"
                    result = prepare_candidate(self.previous, self.work / "receipts",
                                               self.work / "registry.json", self.work / "batch.json", candidate)
                    require(result["status"] == "candidate-ready" and
                            len(result["accepted"]) == len(self.attempts), "candidate-validation-incomplete")
                    meta, files = read_sealed(candidate / "generation", "inventory")
                    states = exact_index(files, meta["towns"])
                    changed = {a["market"]["slug"] for a in self.attempts}
                    require(all(files.get(k) == v for k,v in prior_files.items()
                                if scope(k) in prior["towns"] and scope(k) not in changed),
                            "unchanged-town-bytes-changed")
                    report.update(status="candidate-ready", candidate_inventory_sha256=result["candidate_inventory_sha256"],
                                  town_count=len(meta["towns"]), state_count=states, mirror=meta["mirror"],
                                  new_to_mirror=result["new_to_local_mirror"])
                except (OSError, ValueError, KeyError, TypeError, RuntimeError) as e:
                    import shutil
                    candidate = temp / "verified-candidate"
                    if candidate.exists():
                        shutil.rmtree(candidate)
                    gate = str(e) if isinstance(e, ReviewHold) else "invalid-or-incomplete-candidate"
            report["release_gate"] = gate
            write_record(temp, "adapter-review", report)
        return report
