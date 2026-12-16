"""Backfill already published business indexes; dry run by default.

Pass proven live market slugs (from the public site-index catalog), in batches
of at most 25. Only --publish writes; never touches a directory manifest.
"""
import argparse
import json
from urllib.error import HTTPError
from business_seo import build_business_index, business_objects, read_catalog, record_ready_market, write_catalog
from ingest import DirectoryStorage, encode, storage_missing
from town_seo import BUCKET, SLUG


def prepare_market(storage, slug, publish=False, catalog=None):
    if not SLUG.fullmatch(slug):
        raise ValueError("Invalid town slug")
    root = f"v1/{slug}"
    manifest = json.loads(storage.read(BUCKET, f"{root}/manifest.json", fresh=True))
    if manifest.get("schema_version") != 1 or manifest.get("market", {}).get("slug") != slug:
        raise ValueError("Town is missing or malformed")
    index = build_business_index(manifest, lambda path: storage.read(BUCKET, f"{root}/{path}"))
    if publish:
        for path, expected in business_objects(index, encode).items():
            target = f"{root}/{manifest['version']}/{path}"
            try:
                actual = storage.read(BUCKET, target, fresh=True)
            except HTTPError as error:
                if not storage_missing(error):
                    raise
                actual = None
            if actual is None:
                storage.write(BUCKET, target, expected)
            elif actual != expected:
                raise ValueError("Existing immutable business index differs; not overwritten")
        record_ready_market(storage, index, catalog)
    return len(index["listings"]), sum(row[2] for row in index["listings"].values())


def backfill_existing_markets(storage, folders, *, limit=25):
    states = sorted({slug[-2:].upper() for slug in folders if SLUG.fullmatch(slug)})
    catalogs = {state: read_catalog(storage, state) for state in states}
    original = {state: obj["processed"].copy() for state, obj in catalogs.items()}
    pending = sorted(slug for slug in folders if SLUG.fullmatch(slug)
                     and slug not in original[slug[-2:].upper()])
    if len(pending) > limit:
        from time import time
        offset = (int(time() // 3600) * limit) % len(pending)
        pending = pending[offset:] + pending[:offset]
    for slug in pending[:limit]:
        try:
            count, indexable = prepare_market(storage, slug, publish=True, catalog=catalogs[slug[-2:].upper()])
            print(f"Business SEO {slug}: {count} public profiles, {indexable} indexable", flush=True)
        except (HTTPError, OSError, ValueError, KeyError, TypeError) as error:
            print(f"Business SEO deferred for {slug}: {type(error).__name__}", flush=True)
    for state, catalog in catalogs.items():
        if original[state] != catalog["processed"]:
            write_catalog(storage, state, catalog)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("town", nargs="+")
    p.add_argument("--publish", action="store_true")
    args = p.parse_args()
    towns = list(dict.fromkeys(args.town))
    if len(towns) > 25 or not all(SLUG.fullmatch(slug) for slug in towns):
        p.error("Supply 1–25 valid public town slugs")
    storage = DirectoryStorage()
    failed = False
    for slug in towns:
        try:
            count, indexable = prepare_market(storage, slug, args.publish)
            print(f"{slug}: {count} public profiles, {indexable} indexable", flush=True)
        except (HTTPError, OSError, ValueError, KeyError, TypeError) as error:
            failed = True
            print(f"{slug}: deferred ({type(error).__name__})", flush=True)
    raise SystemExit(int(failed))


if __name__ == "__main__":
    main()
