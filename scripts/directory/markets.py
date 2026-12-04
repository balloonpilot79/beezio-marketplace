"""Census population registry and TIGER legal boundaries for the directory pilot."""

import csv
import io
import re
import zipfile

import shapefile
from shapely.geometry import shape

VINTAGE = 2025
CENSUS = "https://www2.census.gov"
ESTIMATES = f"{CENSUS}/programs-surveys/popest/datasets/2020-{VINTAGE}/cities/totals"
FIRST_PULL = ("ottumwa-ia", "daytona-beach-fl", "fort-lauderdale-fl")
PILOT = {
    "ottumwa-ia": ("1960465", "IA"),
    "daytona-beach-fl": ("1216525", "FL"),
    "fort-lauderdale-fl": ("1224000", "FL"),
    "oskaloosa-ia": ("1959925", "IA"),
}
EXCLUDED_STATES = {"11", "60", "66", "69", "72", "78"}


def eligible_places(content):
    """Complete incorporated-place rows, excluding county portions and split balances."""
    rows = csv.DictReader(io.StringIO(content.decode("cp1252")))
    required = {"SUMLEV", "STATE", "PLACE", "FUNCSTAT", "NAME", f"POPESTIMATE{VINTAGE}"}
    if not required.issubset(rows.fieldnames or []):
        raise ValueError("Unexpected Census population file header")
    places = {}
    for row in rows:
        if row["SUMLEV"] != "162" or row["STATE"] in EXCLUDED_STATES:
            continue
        population = int(row[f"POPESTIMATE{VINTAGE}"])
        if population < 10_000 or row["NAME"].endswith("(balance)") or row["FUNCSTAT"] != "A":
            continue
        geoid = row["STATE"] + row["PLACE"]
        if not re.fullmatch(r"[0-9]{7}", geoid) or geoid in places:
            raise ValueError(f"Invalid or duplicate Census GEOID {geoid}")
        places[geoid] = {"name": row["NAME"], "state_fips": row["STATE"], "population": population}
    return places


def load_market(slug, request):
    geoid, state_abbreviation = PILOT[slug]
    state = geoid[:2]
    places = eligible_places(request(f"{ESTIMATES}/sub-est{VINTAGE}_{int(state)}.csv"))
    if geoid not in places:
        raise ValueError(f"Market {slug} is missing or ineligible in Census Vintage {VINTAGE}")

    stem = f"tl_{VINTAGE}_{state}_place"
    archive = request(f"{CENSUS}/geo/tiger/TIGER{VINTAGE}/PLACE/{stem}.zip")
    with zipfile.ZipFile(io.BytesIO(archive)) as files:
        with shapefile.Reader(
            shp=io.BytesIO(files.read(f"{stem}.shp")),
            shx=io.BytesIO(files.read(f"{stem}.shx")),
            dbf=io.BytesIO(files.read(f"{stem}.dbf")),
        ) as reader:
            for record in reader.iterShapeRecords(fields=["GEOID", "NAME", "MTFCC"]):
                if record.record.GEOID != geoid:
                    continue
                boundary = shape(record.shape.__geo_interface__)
                if record.record.MTFCC != "G4110" or not boundary.is_valid or boundary.is_empty:
                    raise ValueError(f"Invalid incorporated-place boundary for {slug}")
                point = boundary.representative_point()
                return {
                    **places[geoid],
                    "name": record.record.NAME,
                    "state": state_abbreviation,
                    "slug": slug,
                    "id": f"place-{geoid}",
                    "geoid": geoid,
                    "estimate_vintage": VINTAGE,
                    "boundary_vintage": VINTAGE,
                    "point": {"lat": point.y, "lon": point.x},
                }, boundary
    raise ValueError(f"No TIGER boundary for {slug}")
