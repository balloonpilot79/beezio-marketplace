"""Offline candidate-only incremental directory release.

Consumes sealed receipts from incremental_public_mirror's existing publisher
wrapper, never calls a provider. No live workflow imports this module.
"""
import argparse
import json
import math
import re
from datetime import datetime, timezone
from pathlib import Path

from business_seo import build_business_index, business_objects
from capacity_review import MAX_TOWNS, grouped_selection
from incremental_public_mirror import (
    GLOBAL, digest, inventory_towns, merge, new_output, read_sealed,
    verify_town, write_record,
)
from markets import PILOT, STATE_ABBREVIATIONS, market_slug
from pack_public_mirror import CATEGORIES, MAX_OBJECT, scope
from ingest import encode as publisher_encode
from town_seo import MIN_ROWS, build_preview

MAX_ATTEMPTS_PER_UTC_DAY = MAX_TOWNS * 24
DAILY_NEW_TARGET = 100
MAX_DELTA_BYTES = 20 * 1024 * 1024
MAX_DELTA_OBJECTS = 2000
MAX_METADATA_BYTES = 4 * 1024 * 1024
MAX_INVENTORY_METADATA = 32 * 1024 * 1024
GEOID = re.compile(r"[0-9]{7}")
OSM_ID = re.compile(r"(node|way|relation)-([1-9][0-9]*)")
RECEIPT_NAME = re.compile(r"receipt-[1-9][0-9]{0,11}")
CARD_KEYS = {"id", "name", "address", "website", "phone", "lat", "lon", "source_url"}
ADDRESS_KEYS = {"line1", "city", "region", "postal_code"}
OUTCOMES = {"captured", "failed", "capacity-held"}
FAILURE_CODES = {"source-unavailable", "invalid-snapshot", "provider-failure", "capacity-held",
                 "missing-capture", "publisher-deferred"}

class ReviewHold(ValueError):
    pass

def require(condition, code):
    if not condition:
        raise ReviewHold(code)

def utc(value):
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        require(parsed.tzinfo is not None and parsed.utcoffset().total_seconds() == 0, "missing-utc")
        return parsed
    except (ValueError, TypeError, AttributeError) as error:
        raise ReviewHold("invalid-utc") from error

def json_file(path, max_bytes=MAX_METADATA_BYTES):
    path = Path(path)
    require(path.is_file() and not path.is_symlink() and path.stat().st_size <= max_bytes, "invalid-local-metadata")
    try:
        return json.loads(path.read_bytes())
    except (ValueError, UnicodeError) as error:
        raise ReviewHold("invalid-local-json") from error

def registry_map(file):
    registry = json_file(file)
    require(isinstance(registry, dict) and type(registry.get("vintage")) is int
            and isinstance(registry.get("places"), list), "invalid-registry")
    entries = {}
    for row in registry["places"]:
        require(isinstance(row, dict), "invalid-registry-place")
        geoid = row.get("geoid")
        require(isinstance(geoid, str) and GEOID.fullmatch(geoid) and geoid not in entries
                and row.get("state_fips") == geoid[:2] and geoid[:2] in STATE_ABBREVIATIONS
                and type(row.get("population")) is int and row["population"]>=0,
                "invalid-registry-geoid")
        entries[geoid] = row
    require(bool(entries), "empty-registry")
    return registry["vintage"], entries

def selection(batch, entries):
    require(isinstance(batch, dict) and batch.get("schema") == 1 and batch.get("mode") == "fixture-review",
            "explicit-fixture-review-required")
    now = utc(batch.get("observed_at"))
    before = batch.get("attempted_today_before")
    new_before = batch.get("verified_new_today_before")
    require(type(before) is int and type(new_before) is int and 0 <= new_before <= before <= MAX_ATTEMPTS_PER_UTC_DAY
            and batch.get("utc_day") == now.date().isoformat(), "invalid-daily-ledger")
    attempts = batch.get("attempts")
    require(isinstance(attempts,list) and 0 < len(attempts) <= MAX_TOWNS, "batch-size")
    require(all(isinstance(a,dict) and a.get("outcome") in OUTCOMES for a in attempts), "invalid-outcomes")
    selected = [a.get("geoid") for a in attempts]
    require(all(isinstance(x,str) and x in entries for x in selected) and len(set(selected))==len(selected),
            "unknown-duplicate-geoid")
    attempted = sum(a["outcome"] != "capacity-held" for a in attempts)
    require(before + attempted <= MAX_ATTEMPTS_PER_UTC_DAY, "daily-attempt-limit")
    # The existing 3-town rollout can supply observed selection. A separate
    # proposed five-town sequence must match the existing guarded planner.
    planner = batch.get("planner")
    if planner is not None:
        require(isinstance(planner,dict) and type(planner.get("covered_all_states")) is bool, "invalid-planner")
        for key in ("preferred","unseen","due"):
            require(isinstance(planner.get(key),list) and all(isinstance(g,str) and g in entries for g in planner[key]), "invalid-planner-geoids")
        expected=grouped_selection(planner["preferred"],planner["unseen"],planner["due"],planner["covered_all_states"])
        require(expected==selected, "planner-selection-mismatch")
    return now, attempts, before, new_before, attempted

def receipt_path(root, name, budget):
    require(isinstance(name,str) and RECEIPT_NAME.fullmatch(name), "invalid-receipt-name")
    path=Path(root)/name
    require(path.is_dir() and not path.is_symlink(), "missing-or-unsafe-receipt")
    # Check byte/object bounds before reading any untrusted local receipt into
    # memory. Bounds count all candidate receipts, including failed checks.
    count, size = 0, 0
    for child in path.rglob("*"):
        require(not child.is_symlink(), "receipt-symlink")
        if child.is_file():
            n=child.stat().st_size
            require(n <= (MAX_METADATA_BYTES if child.parent==path else MAX_OBJECT), "receipt-object-limit")
            count+=1;size+=n
            require(budget["objects"]+count<=MAX_DELTA_OBJECTS and budget["bytes"]+size<=MAX_DELTA_BYTES,
                    "delta-budget-exceeded")
    require((path/"receipt.json").is_file() and (path/"receipt.sha256").is_file(), "missing-receipt-metadata")
    budget["bytes"]+=size;budget["objects"]+=count
    return path

def point_valid(lat,lon):
    return (type(lat) in (int,float) and type(lon) in (int,float)
            and math.isfinite(lat) and math.isfinite(lon) and -90<=lat<=90 and -180<=lon<=180)

def validate_town(delta, receipt, attempt, registry, vintage, now, prior_files):
    expected=attempt.get("market")
    require(isinstance(expected,dict), "missing-expected-market")
    slug=expected.get("slug")
    geoid=attempt["geoid"]
    require(isinstance(slug,str) and isinstance(expected.get("name"),str) and bool(expected["name"].strip()), "invalid-market")
    info=verify_town(delta,slug)
    require(receipt.get("market")==slug and receipt.get("info")==info, "receipt-market-version")
    manifest=json.loads(delta[f"{slug}/manifest.json"]);market=manifest.get("market",{})
    state=STATE_ABBREVIATIONS[geoid[:2]]
    alias=next((key for key,(gid,st) in PILOT.items() if gid==geoid and st==state),None)
    require(market.get("geoid")==geoid and market.get("id")=="place-"+geoid
            and market.get("state")==state==expected.get("state")
            and market.get("name")==expected["name"] and market.get("slug")==slug
            and slug in (alias,market_slug(expected["name"],state))
            and registry["state_fips"]==geoid[:2], "wrong-geography")
    require(market.get("population")==registry.get("population"), "registry-population-mismatch")
    boundary_vintage=registry.get("population_vintage",vintage) if registry.get("geography_type")=="census-designated-place" else vintage
    require(market.get("boundary_vintage")==boundary_vintage, "wrong-boundary-vintage")
    require(isinstance(market.get("point"),dict) and point_valid(market["point"].get("lat"),market["point"].get("lon")), "invalid-market-point")
    fetched=utc(manifest["fetched_at"])
    require(fetched.timestamp() <= now.timestamp()+300, "future-snapshot")
    prior_path=f"{slug}/manifest.json"
    if prior_path in prior_files:
        previous=json.loads(prior_files[prior_path])
        require(previous["market"].get("geoid")==geoid, "slug-geoid-conflict")
        old_time=utc(previous["fetched_at"])
        require(fetched>=old_time and (fetched!=old_time or manifest["version"]==previous["version"]), "stale-or-conflicting-snapshot")
        require(info["listing_count"] >= 0.7*previous["listing_count"], "listings-fell-over-30-percent")
    # Validate every public card and count. Existing ingest.normalize already
    # tests the actual TIGER polygon; this offline copy cannot re-prove that
    # without the retained boundary. Never infer exact eligibility or ownership.
    seen={};category_counts={}
    for cat, group in manifest["categories"].items():
        require(re.fullmatch(CATEGORIES,cat) is not None, "invalid-category")
        local_ids=set()
        for relative in group["pages"]:
            for row in json.loads(delta[f"{slug}/{relative}"]):
                require(isinstance(row,dict) and set(row)==CARD_KEYS, "unexpected-public-card-fields")
                ident=row.get("id");match=OSM_ID.fullmatch(ident) if isinstance(ident,str) else None
                require(match and len(ident)<=29 and row.get("source_url")==f"https://www.openstreetmap.org/{match[1]}/{match[2]}", "invalid-osm-identity")
                addr=row.get("address")
                require(isinstance(addr,dict) and set(addr).issubset(ADDRESS_KEYS)
                        and addr.get("city")==market["name"] and addr.get("region")==state, "wrong-card-geography")
                require(isinstance(row.get("name"),str) and 0<len(row["name"].strip())<=200
                        and point_valid(row.get("lat"),row.get("lon")), "invalid-card")
                require(ident not in local_ids and (ident not in seen or seen[ident]==row), "duplicate-or-conflicting-card")
                local_ids.add(ident);seen[ident]=row
        category_counts[cat]=len(local_ids)
    require(len(seen)==info["listing_count"] and len(seen)>=MIN_ROWS, "insufficient-real-listings")
    def page(relative):return delta[f"{slug}/{relative}"]
    preview=build_preview(manifest,page)
    actual_preview=json.loads(delta[f"town-seo-preview-{slug}/manifest.json"])
    require(actual_preview==preview and len(preview["rows"])>=MIN_ROWS, "incomplete-or-unproven-seo-preview")
    locator=build_business_index(manifest,page)
    require(set(locator["listings"])==set(seen), "incomplete-business-locator")
    for key,body in business_objects(locator,publisher_encode).items():
        require(json.loads(delta[f"{slug}/{info['version']}/{key}"])==json.loads(body), "business-locator-mismatch")
    return {"geoid":geoid,"slug":slug,"name":market["name"],"state":state,"version":info["version"],
            "listings":len(seen),"category_entries":category_counts,"seo_rows":len(preview["rows"]),
            "indexable_businesses":sum(r[2] for r in locator["listings"].values()),
            "point":preview["point"]}

def keys_for_global(files,town):
    state=town["state"];slug=town["slug"];version=town["version"];suffix=state.lower()
    def doc(key,schema):
        d=json.loads(files[key]);require(isinstance(d,dict) and d.get("schema")==schema, "bad-global-index");return d
    root=doc("site-index/manifest.json",1)
    shard=doc(f"site-index-state-{suffix}/manifest.json",1)
    rows=shard.get("towns")
    require(isinstance(rows,list) and shard.get("state")==state
            and root.get("states",{}).get(state)==len(rows) and len({r[0] for r in rows})==len(rows)
            and [slug[:-3],town["name"]] in rows, "site-index-missing-or-stale")
    sitemap=doc("town-seo-sitemap/manifest.json",1)
    geo=doc(f"town-seo-nearby-{suffix}/manifest.json",1)
    require(sitemap.get("processed",{}).get(slug)==1 and geo.get("state")==state
            and geo.get("towns",{}).get(slug)==[town["name"],*town["point"]], "town-seo-global-missing")
    bus=doc(f"business-seo-sitemap-{suffix}/manifest.json",2)
    business_root=doc("business-seo-sitemap/manifest.json",2)
    active=bus.get("towns",{})
    require(bus.get("processed",{}).get(slug)==version and
            ((active.get(slug)==version) if town["indexable_businesses"] else slug not in active)
            and business_root.get("states",{}).get(state,0)==len(active), "business-seo-global-missing")

def preserve_prior_discovery(prior, combined, retained_towns):
    """A partial mirror must never erase known unchanged discovery entries.

    This does not require a historical seed to have all global indexes. It
    rejects removal or rewriting of previously retained entries in any index.
    """
    def get(files,key):
        return json.loads(files[key]) if key in files else {}
    before_states=get(prior,"site-index/manifest.json").get("states",{})
    after_states=get(combined,"site-index/manifest.json").get("states",{})
    require(all(after_states.get(state,0)>=count for state,count in before_states.items()),"prior-site-index-state-count-decreased")
    for slug in retained_towns:
        st=slug[-2:];state=st.upper()
        idx=f"site-index-state-{st}/manifest.json"
        old_rows=get(prior,idx).get("towns",[])
        before=[row for row in old_rows if isinstance(row,list) and len(row)==2 and row[0]==slug[:-3]]
        if before:
            require(all(row in get(combined,idx).get("towns",[]) for row in before), "prior-site-index-entry-removed")
            require(get(combined,"site-index/manifest.json").get("states",{}).get(state,0)>0,"prior-site-index-state-removed")
        for path,key in (("town-seo-sitemap/manifest.json","processed"),
                         (f"town-seo-nearby-{st}/manifest.json","towns"),
                         (f"business-seo-sitemap-{st}/manifest.json","towns"),
                         (f"business-seo-sitemap-{st}/manifest.json","processed")):
            old=get(prior,path).get(key,{})
            if slug in old:
                require(get(combined,path).get(key,{}).get(slug)==old[slug],"prior-discovery-entry-changed")

def prepare_candidate(previous, receipts_root, registry_file, batch_file, destination):
    """Local candidate only. No publish, cron, provider or automatic promotion."""
    previous=Path(previous);receipts_root=Path(receipts_root);destination=Path(destination)
    require(not previous.is_symlink() and receipts_root.is_dir() and not receipts_root.is_symlink(), "unsafe-local-input")
    vintage, registry = registry_map(registry_file)
    batch=json_file(batch_file)
    now, attempts, before, new_before, attempted=selection(batch,registry)
    json_file(previous/"inventory.json",MAX_INVENTORY_METADATA)
    require((previous/"inventory.sha256").is_file() and not (previous/"inventory.sha256").is_symlink(),"unsafe-base-checksum")
    meta, prior_files=read_sealed(previous,"inventory")
    prior_towns=inventory_towns(prior_files)
    require(meta.get("towns")==prior_towns,"base-inventory-town-mismatch")
    last=meta["last_sequence"]
    require(type(last) is int and last>=0, "invalid-base-sequence")
    base_geoid={}
    for slug in prior_towns:
        old=json.loads(prior_files[f"{slug}/manifest.json"]).get("market",{}).get("geoid")
        if old:
            require(old not in base_geoid or base_geoid[old]==slug, "base-geoid-conflict")
            base_geoid[old]=slug
    budget={"bytes":0,"objects":0}
    accepted=[];held=[];paths=[];combined=dict(prior_files);applied_last=last
    for attempt in attempts:
        record={"geoid":attempt["geoid"],"outcome":attempt["outcome"]}
        if attempt["outcome"]!="captured":
            reason=attempt.get("reason")
            require(reason in FAILURE_CODES, "invalid-failure-reason")
            held.append({**record,"reason":reason});continue
        try:
            path=receipt_path(receipts_root, attempt.get("receipt"),budget)
            receipt,delta=read_sealed(path,"receipt")
            seq=receipt["sequence"]
            require(type(seq) is int and seq>applied_last, "stale-receipt-sequence")
            town=validate_town(delta,receipt,attempt,registry[attempt["geoid"]],vintage,now,prior_files)
            slug=town["slug"]
            require(base_geoid.get(town["geoid"],slug)==slug
                    and not any(t["slug"]==slug for t in accepted), "duplicate-geoid-or-slug")
            require(all(scope(k)==slug or GLOBAL.fullmatch(scope(k)) for k in delta), "cross-town-capture")
            town["new_to_mirror"]=slug not in prior_towns
            town["changed_version"]=slug not in prior_towns or prior_towns[slug]["version"]!=town["version"]
            combined={k:v for k,v in combined.items() if scope(k)!=slug};combined.update(delta)
            accepted.append(town);paths.append(path);applied_last=seq
        except (ValueError,OSError,KeyError,TypeError,AttributeError,IndexError) as error:
            reason=str(error) if isinstance(error,ReviewHold) else "invalid-or-incomplete-receipt"
            held.append({**record,"reason":reason})
    gate=None
    if accepted:
        try:
            gp=receipt_path(receipts_root,batch.get("global_receipt"),budget)
            gm,gfiles=read_sealed(gp,"receipt")
            require(gm.get("market") is None and gm.get("info") is None and type(gm.get("sequence")) is int
                    and gm["sequence"]>applied_last and all(GLOBAL.fullmatch(scope(k)) for k in gfiles), "invalid-terminal-global-receipt")
            # A new public index must be present in the terminal captured
            # independent index run, not synthesized from a partial mirror.
            for town in accepted:
                for key in ("site-index/manifest.json",f"site-index-state-{town['state'].lower()}/manifest.json"):
                    require(key in gfiles,"missing-terminal-site-index-evidence")
            combined.update(gfiles)
            for town in accepted:keys_for_global(combined,town)
            preserve_prior_discovery(prior_files,combined,set(prior_towns)-{t["slug"] for t in accepted})
            paths.append(gp)
        except (ValueError,OSError,KeyError,TypeError,AttributeError,IndexError) as error:
            gate=str(error) if isinstance(error,ReviewHold) else "invalid-or-missing-global-evidence"
    else:
        gate="no-verified-town-changes"
    report={"schema":1,"status":"held" if gate else "candidate-ready",
            "production_authorized":False,"network_reads_added":0,
            "prior_inventory_sha256":digest((previous/"inventory.json").read_bytes()),
            "utc_day":batch["utc_day"],"observed_at":batch["observed_at"],
            "attempted_today_before":before,"attempted_this_batch":attempted,
            "attempted_today_after":before+attempted,"daily_attempt_cap":MAX_ATTEMPTS_PER_UTC_DAY,
            "daily_new_target":DAILY_NEW_TARGET,"new_to_local_mirror":0,
            "reported_verified_new_today_before":new_before,"first_time_publications_verified_by_candidate":None,
            "validated_receipts":accepted,"accepted":[],"exceptions":held,"release_gate":gate,"receipt_budget":budget,
            "catalog_scope":"Directory businesses only; no merchant claims, items for sale, classifieds or paid ads created.",
            "baseline_mirrored_towns":len(prior_towns)}
    # All candidate bytes and metadata are committed into a fresh local
    # directory together. A failed pack never replaces the last generation.
    with new_output(destination) as temp:
        if not gate:
            try:
                summary=merge(previous,paths,temp/"generation")
                inventory,candidate_files=read_sealed(temp/"generation","inventory")
                from collections import Counter
                states=Counter(slug[-2:].upper() for slug in inventory["towns"])
                categories=Counter()
                for slug in inventory["towns"]:
                    manifest=json.loads(candidate_files[f"{slug}/manifest.json"])
                    categories.update({key:value["count"] for key,value in manifest["categories"].items()})
                new_count=sum(t["new_to_mirror"] for t in accepted)
                report.update(new_to_local_mirror=new_count,accepted=accepted,
                              mirrored_towns=summary["towns"],mirrored_states=dict(sorted(states.items())),
                              town_distinct_listing_rows_total=sum(t["listing_count"] for t in inventory["towns"].values()),
                              directory_category_entries=dict(sorted(categories.items())),
                              refreshed_towns=sum(not t["new_to_mirror"] and t["changed_version"] for t in accepted),
                              unchanged_refreshes=sum(not t["new_to_mirror"] and not t["changed_version"] for t in accepted),
                              mirror=summary, candidate_inventory_sha256=digest((temp/"generation/inventory.json").read_bytes()))
            except (ValueError,OSError,KeyError,TypeError) as error:
                # A valid candidate may still fail aggregate pack/file budgets.
                # Never leave a partial generation beside a held report.
                import shutil
                if (temp/"generation").exists():shutil.rmtree(temp/"generation")
                report.update(status="held",release_gate="candidate-merge-or-pack-budget")
        write_record(temp,"candidate-release",report)
    return report

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixture-review",action="store_true",required=True)
    for name in ("previous","receipts-root","registry","batch","output"):
        parser.add_argument("--"+name,type=Path,required=True)
    args=parser.parse_args()
    report=prepare_candidate(args.previous,args.receipts_root,args.registry,args.batch,args.output)
    print(json.dumps(report,sort_keys=True))
    return 0 if report["status"]=="candidate-ready" else 2

if __name__=="__main__":
    try:raise SystemExit(main())
    except ReviewHold as error:raise SystemExit(f"Candidate held: {error}")

