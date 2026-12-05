"""Build the static shopping city index from the GeoNames US postal ZIP archive.

Input: https://www.geonames.org/export/zip/
Source data © GeoNames, CC BY 3.0. Only town, state and unique ZIP are kept.
"""
import re
import sys
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile


def build(source):
    cities = defaultdict(set)
    with ZipFile(source) as archive:
        for line in archive.read("US.txt").decode("utf-8").splitlines():
            country, postal, city, _, state, *_ = line.split("\t")
            if country == "US" and city.strip() and re.fullmatch(r"[A-Z]{2}", state) and re.fullmatch(r"\d{5}", postal):
                cities[(city.strip(), state)].add(postal)
    if not 10_000 <= len(cities) <= 80_000:
        raise ValueError("Unexpected number of US postal cities")
    return "".join(f"{city}\t{state}\t{next(iter(zips)) if len(zips) == 1 else ''}\n"
                   for (city, state), zips in sorted(cities.items(), key=lambda item: (item[0][0].casefold(), item[0][1])))


if __name__ == "__main__":
    Path("public/data/us-postal-cities.tsv").write_text(build(sys.argv[1]), encoding="utf-8")
