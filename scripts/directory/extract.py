"""Convert named features from an OpenStreetMap extract to directory input."""

from collections import defaultdict
import os
import re
import subprocess

import osmium
from shapely.geometry import Point
from shapely.prepared import prep


EXTRACT_NAMES = {"IA": "iowa", "FL": "florida"}
# OpenStreetMap France publishes state-level downloads for a subset of US states.
FRANCE_MIRROR_REGIONS = {
    "CA": "west", "CO": "west", "FL": "south", "GA": "south",
    "IL": "midwest", "MI": "midwest", "NY": "northeast",
}


def extract_name(market):
    name = EXTRACT_NAMES.get(market["state"]) or market["state_name"].strip().lower().replace(" ", "-")
    if not re.fullmatch(r"[a-z]+(?:-[a-z]+)*", name):
        raise ValueError("Missing a valid Geofabrik state name")
    return name


def geofabrik_download(root, name):
    url = root + name + "-latest.osm.pbf"
    for _ in range(3):
        result = subprocess.run([
            "curl", "--head", "--fail", "--silent", "--show-error", "--connect-timeout", "12",
            "--max-time", "25", "--retry", "2", "--retry-all-errors", "--retry-max-time", "60",
            "--output", os.devnull, "--write-out", "%{redirect_url}", url,
        ], capture_output=True, text=True, check=False)
        if result.returncode:
            raise ValueError(f"Geofabrik archive discovery failed (curl {result.returncode})")
        redirect = result.stdout.strip()
        if not redirect:
            return url
        # Some Geofabrik redirects still use HTTP. Request the same archive over HTTPS.
        url = redirect.replace("http://", "https://", 1)
        if not url.startswith(root):
            raise ValueError("Geofabrik archive redirect left the expected state path")
    raise ValueError("Too many Geofabrik archive redirects")


def download_extract(market, extract_dir):
    name = extract_name(market)
    root = f"https://download.geofabrik.de/north-america/us/{name}/"
    extract_dir.mkdir(parents=True, exist_ok=True)
    archive = extract_dir / (name + ".osm.pbf")
    staged = archive.with_suffix(".tmp")
    last_error = None
    region = FRANCE_MIRROR_REGIONS.get(market["state"])
    providers = ["Geofabrik"] + (["OpenStreetMap France"] if region else [])
    for provider in providers:
        try:
            if provider == "Geofabrik":
                url = geofabrik_download(root, name)
            else:
                url = f"https://download.openstreetmap.fr/extracts/north-america/us-{region}/{name}.osm.pbf"
            print(f"Downloading {name} OSM extract from {provider}", flush=True)
            transfer = [
                "curl", "--proto", "=https", "--fail", "--silent", "--show-error",
                "--connect-timeout", "20", "--speed-time", "60", "--speed-limit", "1024",
                "--max-filesize", "3500000000", "--output", str(staged),
            ]
            if provider == "Geofabrik":
                result = subprocess.run([*transfer, "--max-time", "900", url], check=False)
                if result.returncode:
                    # Only resume immutable, dated archives. A -latest URL may
                    # point to different bytes after the failed transfer.
                    dated = re.fullmatch(rf"{re.escape(name)}-[0-9]+\.osm\.pbf", url.rsplit("/", 1)[-1])
                    partial = staged.stat().st_size if staged.exists() else 0
                    if dated and partial and result.returncode in {18, 28, 56, 92}:
                        print(f"Resuming {name} Geofabrik download at byte {partial}", flush=True)
                        result = subprocess.run([
                            *transfer, "--max-time", "420", "--continue-at", "-", url,
                        ], check=False)
                    else:
                        staged.unlink(missing_ok=True)
                        result = subprocess.run([*transfer, "--max-time", "900", url], check=False)
            else:
                result = subprocess.run([
                    *transfer, "--max-time", "600", "--retry", "1", "--retry-all-errors",
                    "--retry-max-time", "630", url,
                ], check=False)
            if result.returncode:
                raise ValueError(f"{provider} download failed (curl {result.returncode})")
            with osmium.io.Reader(osmium.io.File(str(staged), "pbf")) as reader:
                reader.header()
            staged.replace(archive)
            return {"provider": provider, "source_url": url}
        except (OSError, ValueError, RuntimeError) as error:
            staged.unlink(missing_ok=True)
            last_error = error
            print(f"{provider}: {error}", flush=True)
    raise ValueError(f"No usable state extract for {name}: {last_error}")


class DirectoryExtractor(osmium.SimpleHandler):
    def __init__(self, markets, categories):
        super().__init__()
        self.markets = [(boundary.bounds, prep(boundary), {}) for _, boundary in markets]
        self.filters = {
            tag: frozenset(value for group in groups.values() for value in group)
            for tag, groups in categories.items()
        }

    def candidate(self, tags):
        return tags.get("name") and any(tags.get(key) in values for key, values in self.filters.items())

    def add(self, kind, entity, lon, lat, osm_id=None):
        point = None
        for (west, south, east, north), boundary, records in self.markets:
            if not (west <= lon <= east and south <= lat <= north):
                continue
            if point is None:
                point = Point(lon, lat)
            if not boundary.covers(point):
                continue
            key = (kind, entity.id if osm_id is None else osm_id)
            row = {"type": kind, "id": key[1], "version": entity.version, "tags": dict(entity.tags)}
            coords = {"lon": lon, "lat": lat}
            if kind == "node":
                row.update(coords)
            else:
                row["center"] = coords
            records[key] = row

    def node(self, entity):
        if self.candidate(entity.tags) and entity.location.valid():
            self.add("node", entity, entity.location.lon, entity.location.lat)

    def way(self, entity):
        if self.candidate(entity.tags):
            self.add_center("way", entity, entity.nodes)

    def area(self, entity):
        if not entity.from_way() and self.candidate(entity.tags):
            self.add_center("relation", entity, (node for ring in entity.outer_rings() for node in ring), entity.orig_id())

    def add_center(self, kind, entity, nodes, osm_id=None):
        points = [(node.location.lon, node.location.lat) for node in nodes if node.location.valid()]
        if points:
            xs, ys = zip(*points)
            self.add(kind, entity, (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, osm_id)


def extract_markets(entries, extract_dir, categories, *, source=None):
    by_state = defaultdict(list)
    for market, boundary in entries:
        by_state[market["state"]].append((market, boundary))
    for state, markets in by_state.items():
        name = extract_name(markets[0][0])
        filename = extract_dir / f"{name}.osm.pbf"
        with osmium.io.Reader(str(filename)) as reader:
            timestamp = reader.header().get("osmosis_replication_timestamp")
        extractor = DirectoryExtractor(markets, categories)
        print(f"Reading {name} OSM archive ({timestamp})", flush=True)
        extractor.apply_file(
            str(filename), locations=True, idx="sparse_mem_array",
            filters=[osmium.filter.KeyFilter("name")],
        )
        for (market, boundary), (_, _, records) in zip(markets, extractor.markets):
            payload = {
                "elements": list(records.values()),
                "source_extract": {
                    **(source or {
                        "provider": "Geofabrik",
                        "source_url": f"https://download.geofabrik.de/north-america/us/{name}.html",
                    }),
                    "replication_timestamp": timestamp,
                },
            }
            yield market, boundary, payload
