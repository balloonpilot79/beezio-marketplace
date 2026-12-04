"""Publish the validated first pilot snapshot without re-downloading the state archives."""

import argparse
import gzip
import json
from pathlib import Path

from ingest import LICENSE, make_artifacts, publish
from markets import FIRST_PULL, PILOT


def prepare(seed):
    snapshots = []
    for slug in FIRST_PULL:
        data = seed[slug]
        market = data["market"]
        geoid, state = PILOT[slug]
        if market["slug"] != slug or market["geoid"] != geoid or market["state"] != state:
            raise ValueError(f"Incorrect market in prepared snapshot: {slug}")
        timestamp = data["fetched_at"]
        records = []
        ids = set()
        for card in data["records"]:
            kind, osm_id = card["id"].split("-", 1)
            if kind not in {"node", "way", "relation"} or card["id"] in ids:
                raise ValueError(f"Duplicate or invalid source ID in {slug}")
            ids.add(card["id"])
            records.append({
                **card,
                "market_id": market["id"],
                "osm_type": kind,
                "osm_id": int(osm_id),
                "osm_version": None,
                "fetched_at": timestamp,
                "license": LICENSE,
                "source": "OpenStreetMap",
                "schema_version": 1,
            })
        records.sort(key=lambda entry: (entry["name"].casefold(), entry["id"]))
        artifacts, manifest, normalized = make_artifacts(market, records, timestamp)
        manifest["source_extract"] = data["source_extract"]
        snapshots.append((market, artifacts, manifest, normalized, None))
        print(f"{slug}: verified {len(records)} listings", flush=True)
    return snapshots


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("seed", type=Path)
    parser.add_argument("--publish", action="store_true")
    args = parser.parse_args()
    with gzip.open(args.seed, "rt", encoding="utf-8") as file:
        seed = json.load(file)
    snapshots = prepare(seed)
    if args.publish:
        for snapshot in snapshots:
            publish(*snapshot)


if __name__ == "__main__":
    main()
