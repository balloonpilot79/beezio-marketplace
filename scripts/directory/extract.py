"""Convert named features from an OpenStreetMap extract to directory input."""

from collections import defaultdict
import re

import osmium
from shapely.geometry import Point
from shapely.prepared import prep


EXTRACT_NAMES = {"IA": "iowa", "FL": "florida"}


def extract_name(market):
    name = EXTRACT_NAMES.get(market["state"]) or market["state_name"].strip().lower().replace(" ", "-")
    if not re.fullmatch(r"[a-z]+(?:-[a-z]+)*", name):
        raise ValueError("Missing a valid Geofabrik state name")
    return name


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


def extract_markets(entries, extract_dir, categories):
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
                    "provider": "Geofabrik",
                    "source_url": f"https://download.geofabrik.de/north-america/us/{name}.html",
                    "replication_timestamp": timestamp,
                },
            }
            yield market, boundary, payload
