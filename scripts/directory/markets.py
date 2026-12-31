"""Census population registry and TIGER legal boundaries for the directory pilot."""

import csv
import unicodedata
import io
import re
import zipfile

import shapefile
from shapely.geometry import shape
from hawaii_cdp import HAWAII_BOUNDARY_SOURCE, HAWAII_VINTAGE, hawaii_places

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
STATE_ABBREVIATIONS = dict(zip(
    "01 02 04 05 06 08 09 10 12 13 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41 42 44 45 46 47 48 49 50 51 53 54 55 56".split(),
    "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(),
    strict=True,
))
EXCLUDED_STATES = {"11", "60", "66", "69", "72", "78"}


# Owner-approved tourist towns below the normal 10,000 population threshold.
TOURISM_MARKET_EXCEPTIONS = {"4728800", "4758080"}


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
        geoid = row["STATE"] + row["PLACE"]
        if (population < 10_000 and geoid not in TOURISM_MARKET_EXCEPTIONS) or row["NAME"].endswith("(balance)") or row["FUNCSTAT"] != "A":
            continue
        if not re.fullmatch(r"[0-9]{7}", geoid) or geoid in places:
            raise ValueError(f"Invalid or duplicate Census GEOID {geoid}")
        places[geoid] = {
            "name": row["NAME"], "state_fips": row["STATE"], "population": population,
            "state_name": row.get("STNAME", ""),
        }
    return places


def load_national_places(request, *, include_hawaii=False):
    """Preserve the existing registry unless the reviewed Hawaii rollout is enabled."""
    places = eligible_places(request(f"{ESTIMATES}/sub-est{VINTAGE}.csv"))
    if not include_hawaii:
        return places
    hawaii = hawaii_places()
    if places.keys() & hawaii.keys() or any(key.startswith("15") for key in places):
        raise ValueError("Unexpected incorporated-place Hawaii overlap; review geography source")
    return {**places, **hawaii}


def market_slug(name, state):
    name = unicodedata.normalize("NFKD", name.lower())
    name = "".join(char for char in name if not unicodedata.combining(char) and char not in "'’")
    return re.sub(r"[^a-z0-9]+", "-", name).strip("-") + "-" + state.lower()


def load_market(slug, request):
    geoid, _ = PILOT[slug]
    places = eligible_places(request(f"{ESTIMATES}/sub-est{VINTAGE}_{int(geoid[:2])}.csv"))
    return load_place(geoid, places, request, slug)


def load_place(geoid, places, request, slug=None):
    state = geoid[:2]
    state_abbreviation = STATE_ABBREVIATIONS[state]
    if geoid not in places:
        raise ValueError(f"Market {geoid} is missing or ineligible in Census Vintage {VINTAGE}")

    place = places[geoid]
    cdp = place.get("geography_type") == "census-designated-place"
    if cdp and (state != "15" or place.get("population_vintage") != HAWAII_VINTAGE):
        raise ValueError("CDP exception is limited to the verified Hawaii 2020 registry")
    vintage = HAWAII_VINTAGE if cdp else VINTAGE
    stem = f"tl_{vintage}_{state}_place"
    source = HAWAII_BOUNDARY_SOURCE if cdp else f"{CENSUS}/geo/tiger/TIGER{vintage}/PLACE/{stem}.zip"
    archive = request(source)
    with zipfile.ZipFile(io.BytesIO(archive)) as files:
        with shapefile.Reader(
            shp=io.BytesIO(files.read(f"{stem}.shp")),
            shx=io.BytesIO(files.read(f"{stem}.shx")),
            dbf=io.BytesIO(files.read(f"{stem}.dbf")),
        ) as reader:
            for record in reader.iterShapeRecords(fields=["GEOID", "NAME", "MTFCC", "FUNCSTAT"]):
                if record.record.GEOID != geoid:
                    continue
                boundary = shape(record.shape.__geo_interface__)
                expected_class = "G4210" if cdp else "G4110"
                if (record.record.MTFCC != expected_class or not boundary.is_valid or boundary.is_empty
                        or (cdp and (record.record.FUNCSTAT != "S" or record.record.NAME != place["census_name"]))):
                    raise ValueError(f"Invalid {'CDP' if cdp else 'incorporated-place'} boundary for {geoid}")
                name = place["name"] if cdp else record.record.NAME
                place_slug = slug or market_slug(name, state_abbreviation)
                if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{2}", place_slug) or len(place_slug) > 100:
                    raise ValueError(f"Invalid market slug for {geoid}")
                point = boundary.representative_point()
                return {
                    **place,
                    "name": name,
                    "state": state_abbreviation,
                    "slug": place_slug,
                    "id": f"place-{geoid}",
                    "geoid": geoid,
                    **({"boundary_source": source} if cdp else {"estimate_vintage": VINTAGE}),
                    "boundary_vintage": vintage,
                    "point": {"lat": point.y, "lon": point.x},
                }, boundary
    raise ValueError(f"No TIGER boundary for {geoid}")
