"""Offline review contract for a future five-town/hour directory publisher.

This module performs NO HTTP calls, reads no credentials, and is not imported
by rollout.py, ingest.py or any production workflow. The test harness models
verified writes and a durable spend ledger; production wiring is a separate gate.
"""
from dataclasses import asdict, dataclass
import base64
import gzip
import hashlib
import io
import json
import re

STORAGE_LIMIT = 800_000_000  # 80% of documented 1 GB, decimal and conservative
EGRESS_LIMIT = 4_000_000_000  # 80% of each separate 5 GB cached/uncached cap
MAX_PRIVATE_BYTES = 25_000_000
MAX_PUBLIC_BYTES = 100_000
ATTESTATION_AGE = 3600
RETRY_AFTER = 7 * 86400
REFRESH_AFTER = 180 * 86400
MAX_TOWNS = 5
ARCHIVE_SCHEMA = "beezio-directory-private-gzip-v1"


class CapacityHold(ValueError):
    """No safe capacity admission: do not mark a town attempted."""


def encode(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)+"\n").encode()


def encode_archive(body):
    """Keep the exact original bytes and hash in an application/json envelope.
    Compression is optional and must save space after base64 overhead.
    Both representations are readable by decode_archive.
    """
    if not isinstance(body, bytes) or len(body)>MAX_PRIVATE_BYTES:
        raise ValueError("Private archive exceeds its documented bound")
    json.loads(body)  # Validate actual source JSON; don't compress arbitrary files.
    compressed=encode({"schema":ARCHIVE_SCHEMA,"encoding":"gzip+base64",
                       "originalSize":len(body),"sha256":hashlib.sha256(body).hexdigest(),
                       "data":base64.b64encode(gzip.compress(body,mtime=0)).decode("ascii")})
    return compressed if len(compressed)<len(body) else body


def decode_archive(body):
    if not isinstance(body,bytes) or len(body)>MAX_PRIVATE_BYTES:
        raise ValueError("Private archive exceeds its documented bound")
    data=json.loads(body)
    # Ordinary legacy source JSON remains byte-for-byte readable.
    if not isinstance(data,dict) or data.get("schema")!=ARCHIVE_SCHEMA:
        return body
    if data.get("encoding")!="gzip+base64" or type(data.get("originalSize")) is not int or not 0<data["originalSize"]<=MAX_PRIVATE_BYTES:
        raise ValueError("Bad private archive metadata")
    compressed=base64.b64decode(data["data"],validate=True)
    with gzip.GzipFile(fileobj=io.BytesIO(compressed)) as handle:
        raw=handle.read(data["originalSize"]+1)
    if len(raw)!=data["originalSize"] or hashlib.sha256(raw).hexdigest()!=data["sha256"]:
        raise ValueError("Private archive integrity failure")
    json.loads(raw)
    return raw


@dataclass(frozen=True)
class AccountUsage:
    """Fresh operator-reviewed organization-wide values; not inferred from a bucket."""
    measurement_id: str
    measured_at: int
    period_start: int
    period_end: int
    storage_bytes: int
    cached_egress_bytes: int
    uncached_egress_bytes: int
    verified_free_plan: bool
    verified_no_paid_overrun: bool

    def validate(self,now):
        if not self.measurement_id or self.verified_free_plan is not True or self.verified_no_paid_overrun is not True:
            raise CapacityHold("Verified current Free plan and spending protection required")
        if not self.period_start<=self.measured_at<=now<self.period_end or now-self.measured_at>ATTESTATION_AGE:
            raise CapacityHold("Fresh account-level current-period usage is required")
        for value in (self.storage_bytes,self.cached_egress_bytes,self.uncached_egress_bytes):
            if type(value) is not int or value<0:raise CapacityHold("Usage unavailable or invalid")


@dataclass(frozen=True)
class Reserved:
    """Persistent conservative cumulative budget since the usage measurement."""
    measurement_id: str
    storage_bytes: int=0
    egress_bytes: int=0


def reserve(usage,ledger,now,write_bytes,read_bytes):
    """Admission must be persisted BEFORE any provider call. Failed attempts
    stay reserved. Both egress lanes reserve the same upper-bound bytes because
    the actual cache classification isn't known in advance.
    """
    usage.validate(now)
    if ledger.measurement_id!=usage.measurement_id:raise CapacityHold("Missing matching durable reservation ledger")
    if any(type(v) is not int or v<0 for v in (write_bytes,read_bytes,ledger.storage_bytes,ledger.egress_bytes)):
        raise CapacityHold("Missing nonnegative exact byte bounds")
    candidate=Reserved(usage.measurement_id,ledger.storage_bytes+write_bytes,ledger.egress_bytes+read_bytes)
    if (usage.storage_bytes+candidate.storage_bytes>STORAGE_LIMIT or
        usage.cached_egress_bytes+candidate.egress_bytes>EGRESS_LIMIT or
        usage.uncached_egress_bytes+candidate.egress_bytes>EGRESS_LIMIT):
        raise CapacityHold("Verified free-tier headroom exhausted; retain checkpoint and live manifest")
    return candidate


@dataclass(frozen=True)
class ObjectWrite:
    bucket: str
    path: str
    body: bytes
    manifest: bool=False


@dataclass(frozen=True)
class TownWritePlan:
    geoid: str
    writes: tuple
    # Additional bounds for prior manifests/checkpoint, SEO/site-index, retries,
    # object metadata/listing responses and external concurrent readback.
    # These MUST be established by the production adapter, not guessed.
    other_write_bytes: int
    other_read_bytes: int

    def costs(self):
        if not re.fullmatch(r"[0-9]{7}",self.geoid) or not self.writes:
            raise CapacityHold("Invalid town write plan")
        if any(type(v) is not int or v<0 for v in (self.other_write_bytes,self.other_read_bytes)):
            raise CapacityHold("Auxiliary write/read bounds required")
        paths=set()
        for index,obj in enumerate(self.writes):
            if obj.bucket not in ("directory-source","directory-public") or not obj.path or (obj.bucket,obj.path) in paths:
                raise CapacityHold("Invalid or duplicate object plan")
            paths.add((obj.bucket,obj.path))
            limit=MAX_PRIVATE_BYTES if obj.bucket=="directory-source" else MAX_PUBLIC_BYTES
            if not isinstance(obj.body,bytes) or not 0<len(obj.body)<=limit:
                raise CapacityHold("Object exceeds current bucket limit")
            if obj.manifest!=(index==len(self.writes)-1) or (obj.manifest and (obj.bucket!="directory-public" or not re.fullmatch(r"v1/[a-z0-9-]+/manifest\.json",obj.path))):
                raise CapacityHold("Exact town manifest must be written last")
        size=sum(len(obj.body) for obj in self.writes)
        # Retained immutable objects conservatively count as full writes.
        # Existing request retry limit is 3; allow up to 2 readback operations
        # for lost-response conflict/verification per write, each 3 attempts.
        return size+self.other_write_bytes,6*size+self.other_read_bytes


def prepare_snapshot(market,artifacts,manifest,source,raw,*,other_write_bytes,other_read_bytes):
    """Pure adapter for existing build_snapshot's five-tuple.
    Not a substitute for publish()'s previous-manifest and SEO safety checks.
    Private archive filenames differ only for compressed copies; a future reader
    must try the old exact JSON path first, then the .gzip.json sibling.
    """
    slug,geoid=market["slug"],market["geoid"]
    version=manifest["version"]
    vintage=market.get("boundary_vintage")
    if (not re.fullmatch(r"[a-z0-9-]+",slug) or not re.fullmatch(r"[0-9]{7}",geoid) or
        not isinstance(vintage,(str,int)) or not re.fullmatch(r"[0-9]{4}",str(vintage)) or
        not re.fullmatch(r"[a-f0-9]{24}",version) or hashlib.sha256(source).hexdigest()[:24]!=version or
        manifest.get("market",{}).get("geoid")!=geoid or manifest.get("market",{}).get("slug")!=slug or
        manifest.get("schema_version")!=1 or type(manifest.get("listing_count")) is not int or manifest["listing_count"]<=0):
        raise ValueError("Snapshot identity or provenance invalid")
    expected=[]
    for category,group in manifest["categories"].items():
        if not re.fullmatch(r"[a-z0-9-]+",category):raise ValueError("Invalid public category")
        for index,path in enumerate(group["pages"],1):
            if path!=f"{version}/{category}/{index}.json":raise ValueError("Unexpected public page path")
            expected.append(path)
    if not expected or len(expected)!=len(set(expected)) or set(expected)!=set(artifacts):
        raise ValueError("Manifest references incomplete or duplicated public pages")
    writes=[]
    private_root=f"osm/{vintage}/{slug}/{version}"
    for name,body in (("normalized",source),("raw",raw)):
        if body is None:continue
        archive=encode_archive(body)
        extension=".json" if archive==body else ".gzip.json"
        writes.append(ObjectWrite("directory-source",f"{private_root}/{name}{extension}",archive))
    public_root=f"v1/{slug}"
    for path in sorted(artifacts):
        writes.append(ObjectWrite("directory-public",f"{public_root}/{path}",artifacts[path]))
    writes.append(ObjectWrite("directory-public",f"{public_root}/manifest.json",encode(manifest),True))
    result=TownWritePlan(geoid,tuple(writes),other_write_bytes,other_read_bytes)
    result.costs()
    return result


def grouped_selection(preferred,unseen,due,covered_all_states):
    """Candidate order comes from existing selector. Preserve coverage-first
    passes; after all states represented, prefer same-state new towns with one
    reserved due slot. No checkpoint mutation or loss of unselected towns.
    """
    first=list(dict.fromkeys(preferred))[:MAX_TOWNS]
    if not covered_all_states or not first:return first
    available=list(dict.fromkeys(unseen))
    retry=list(dict.fromkeys(due))
    anchor=first[0][:2]
    due_slot=next((x for x in first if x in retry),retry[0] if retry else None)
    cap=MAX_TOWNS-(1 if due_slot else 0)
    ordered=[x for x in [*first,*available] if x in available and x[:2]==anchor]
    ordered+=list(first)+available
    result=[]
    for geoid in ordered:
        if geoid in available and geoid not in result and len(result)<cap:result.append(geoid)
    if due_slot and due_slot not in result:result.append(due_slot)
    for geoid in first+retry:
        if geoid not in result and len(result)<MAX_TOWNS:result.append(geoid)
    return result


def review_batch(usage,ledger,now,plans,checkpoint,provider,persist_reservation,persist_checkpoint):
    """Mockable proof of safe sequencing; no production provider is supplied.
    A capacity hold does not consume attempts. Failed immutable writes keep
    the previous pointer, a retry date, and their reservation. No deletion.
    The provider must perform verified immutable writes and verified atomic
    manifest replacement, matching the currently serialized publisher.
    """
    completed=[];deferred=[];held=[]
    if len(plans)>MAX_TOWNS or len({p.geoid for p in plans})!=len(plans):
        raise ValueError("Batch over capacity or duplicate municipality")
    for index,plan in enumerate(plans):
        try:
            write,read=plan.costs()
            next_ledger=reserve(usage,ledger,now,write,read)
        except CapacityHold:
            held.extend(p.geoid for p in plans[index:]);break
        persist_reservation(asdict(next_ledger))  # Must be durable; failure aborts all further writes.
        ledger=next_ledger
        try:
            for obj in plan.writes:
                provider.write_verified(obj)
        except (OSError,ValueError,RuntimeError):
            checkpoint[plan.geoid]={"next_attempt":now+RETRY_AFTER}
            deferred.append(plan.geoid)
        else:
            checkpoint[plan.geoid]={"next_attempt":now+REFRESH_AFTER}
            completed.append(plan.geoid)
        persist_checkpoint(checkpoint)
    return {"completed":completed,"deferred":deferred,"held":held,"reservation":asdict(ledger)}
