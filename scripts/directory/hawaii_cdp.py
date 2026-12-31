"""Pinned Hawaii statistical-place registry from the official 2020 PL 94-171 count.

Hawaii has no Census-recognized incorporated places. These are the 32 full,
state-contained census-designated places with 2020 POP100 >= 10,000. Snapshot
avoids a redundant network download every two hours; the official archival
source is verified by `verify_hawaii_sources.py`. No API key is required.
Source documentation:
https://www.census.gov/programs-surveys/geography/about/glossary.html
https://www2.census.gov/programs-surveys/decennial/2020/technical-documentation/complete-tech-docs/summary-file/2020Census_PL94_171Redistricting_StatesTechDoc_English.pdf
"""
import csv
import hashlib
import io
import re
import zipfile
from collections import Counter, defaultdict

HAWAII_VINTAGE = 2020
HAWAII_POPULATION_SOURCE = "https://www2.census.gov/programs-surveys/decennial/2020/data/01-Redistricting_File--PL_94-171/Hawaii/hi2020.pl.zip"
HAWAII_POPULATION_SHA256 = "b7e1ba6350c5d75267b688504052af001ad227763995f6bb26ccdd92fc45261f"
HAWAII_BOUNDARY_SOURCE = "https://www2.census.gov/geo/tiger/TIGER2020/PLACE/tl_2020_15_place.zip"
# GEOID, Census basename, POP100, County GEOID, County name, from levels 160/155/050.
_SNAPSHOT = """1500550,Aiea,10408,15003,Honolulu County
1506290,East Honolulu,50922,15003,Honolulu County
1507450,Ewa Beach,16415,15003,Honolulu County
1507470,Ewa Gentry,25707,15003,Honolulu County
1510000,Halawa,15016,15003,Honolulu County
1512600,Hawaiian Paradise Park,14957,15001,Hawaii County
1514650,Hilo,44186,15001,Hawaii County
1522700,Kahului,28219,15009,Maui County
1523000,Kailua,19713,15001,Hawaii County
1523150,Kailua,40514,15003,Honolulu County
1523675,Kaiminani,12590,15001,Hawaii County
1528250,Kaneohe,37430,15003,Honolulu County
1528850,Kapaa,11652,15007,Kauai County
1530300,Kapolei,21411,15003,Honolulu County
1536500,Kihei,21423,15009,Maui County
1542950,Lahaina,12702,15009,Maui County
1547300,Maili,11535,15003,Honolulu County
1547600,Makakilo,19877,15003,Honolulu County
1551000,Mililani Mauka,21075,15003,Honolulu County
1551050,Mililani Town,28121,15003,Honolulu County
1553900,Nanakuli,12195,15003,Honolulu County
1556685,Ocean Pointe,14965,15003,Honolulu County
1562600,Pearl City,45295,15003,Honolulu County
1568815,Royal Kunia,14896,15003,Honolulu County
1569050,Schofield Barracks,14904,15003,Honolulu County
1571550,Urban Honolulu,350964,15003,Honolulu County
1572650,Wahiawa,18658,15003,Honolulu County
1574450,Waianae,13614,15003,Honolulu County
1577450,Wailuku,17697,15009,Maui County
1577750,Waimalu,13817,15003,Honolulu County
1579700,Waipahu,43485,15003,Honolulu County
1579860,Waipio,12082,15003,Honolulu County
"""


def pinned_rows():
    return sorted((geoid, name, int(population), county, county_name)
                  for geoid, name, population, county, county_name in csv.reader(io.StringIO(_SNAPSHOT)))


def source_rows(content):
    """Reproduce the eligible subset from the original Census geographic header."""
    if hashlib.sha256(content).hexdigest() != HAWAII_POPULATION_SHA256:
        raise ValueError("Unexpected Hawaii 2020 Census archive checksum")
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        with archive.open("higeo2020.pl") as stream:
            rows = list(csv.reader(io.TextIOWrapper(stream, encoding="utf-8"), delimiter="|"))
    # 2020 PL geography header: SUMLEV [2], GEOVAR [3], GEOCOMP [4],
    # GEOID [8], GEOCODE [9], STATE [12], COUNTY [14], PLACE [29],
    # BASENAME [86], NAME [87], FUNCSTAT [88], POP100 [90], LSADC [94].
    if any(len(row) != 97 for row in rows):
        raise ValueError("Unexpected 2020 Census geographic record width")
    full = [r for r in rows if r[0:2] == ["PLST", "HI"] and r[3:5] == ["00", "00"] and r[12] == "15"]
    counties = {r[14]: r[87] for r in full if r[2] == "050"}
    place_counties = defaultdict(set)
    for row in full:
        if row[2] == "155":
            place_counties[row[12] + row[29]].add(row[14])
    result = []
    seen = set()
    for row in full:
        if row[2] != "160":
            continue
        geoid = row[12] + row[29]
        if (not re.fullmatch(r"15[0-9]{5}", geoid) or row[8] != "1600000US" + geoid
                or row[9] != geoid or row[88] != "S" or row[94] != "57" or geoid in seen):
            raise ValueError("Unexpected or duplicate Hawaii CDP full-place row")
        seen.add(geoid)
        population = int(row[90])
        if population < 10_000:
            continue
        matches = place_counties[geoid]
        if len(matches) != 1:
            raise ValueError("Ambiguous county for eligible Hawaii CDP")
        county = next(iter(matches))
        result.append((geoid, row[86], population, "15" + county, counties[county]))
    if not result:
        raise ValueError("No eligible Hawaii CDP rows in Census archive")
    return sorted(result)


def hawaii_places():
    """Only Hawaii uses this 2020 decennial population registry."""
    rows = pinned_rows()
    names = Counter(name.casefold() for _, name, _, _, _ in rows)
    places = {}
    for geoid, census_name, population, county_fips, county_name in rows:
        if not re.fullmatch(r"15[0-9]{5}", geoid) or geoid in places or population < 10_000:
            raise ValueError("Invalid pinned Hawaii CDP")
        # Two real, same-named Kailua CDPs must never share a storage key.
        display_name = (f"{census_name} ({county_name})"
                        if names[census_name.casefold()] > 1 else census_name)
        places[geoid] = {
            "name": display_name, "census_name": census_name, "state_fips": "15",
            "state_name": "Hawaii", "population": population,
            "county_fips": county_fips, "county_name": county_name,
            "geography_type": "census-designated-place",
            "population_vintage": HAWAII_VINTAGE,
            "population_reference_date": "2020-04-01",
            "population_measure": "decennial-census-count",
            "population_source": HAWAII_POPULATION_SOURCE,
        }
    return places
