"""Build representative ZIPs for multi-ZIP towns from GeoNames (CC BY 3.0).
Input: https://download.geonames.org/export/zip/US.zip
Keep only ZIPs with a published Census ZCTA coordinate; these are proximity anchors,
not boundaries or fulfillment ZIPs. Usage: python scripts/build-promotion-market-zips.py US.zip
"""
import csv
import statistics
import sys
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile

public = Path("public/data")
coords = {zip_code: (float(lat), float(lon)) for zip_code, lat, lon in csv.reader((public / "us-zcta-2024.csv").open())}
ambiguous = {tuple(row[:2]) for line in (public / "us-postal-cities.tsv").read_text().splitlines()
             if len(row := line.split("\t")) == 3 and not row[2]}
places = defaultdict(set)
with ZipFile(sys.argv[1]) as archive:
    for line in archive.read("US.txt").decode("utf-8").splitlines():
        country, zip_code, city, _, state, *_ = line.split("\t")
        if country == "US" and (city, state) in ambiguous and zip_code in coords:
            places[city, state].add(zip_code)
if len(places) < 1000:
    raise ValueError("Unexpectedly small GeoNames source")
rows = []
for (city, state), zips in sorted(places.items()):
    lat, lon = (statistics.median(coords[zip_code][axis] for zip_code in zips) for axis in range(2))
    closest = min(zips, key=lambda z: ((coords[z][0]-lat)**2 + (coords[z][1]-lon)**2, z))
    rows.append(f"{city}\t{state}\t{closest}\n")
(public / "us-promotion-market-zips.tsv").write_text("".join(rows), encoding="utf-8")
