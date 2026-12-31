"""Read-only source validation: reproduce population snapshot and inspect every actual TIGER polygon."""
import hashlib
from hawaii_cdp import HAWAII_BOUNDARY_SOURCE, HAWAII_POPULATION_SOURCE, pinned_rows, source_rows, hawaii_places
from markets import load_place
from ingest import request

def main():
    if source_rows(request(HAWAII_POPULATION_SOURCE)) != pinned_rows():
        raise ValueError("Pinned Hawaii population snapshot differs from official 2020 Census")
    boundary = request(HAWAII_BOUNDARY_SOURCE)
    if hashlib.sha256(boundary).hexdigest() != "93fc21bf4fe2080ec587678fa9a8f3009cfb8d5fc293263a30256cbd1b0b3e68":
        raise ValueError("Unexpected Hawaii TIGER 2020 archive checksum")
    places = hawaii_places()
    slugs = set()
    for geoid in places:
        market, polygon = load_place(geoid, places, lambda url: boundary if url == HAWAII_BOUNDARY_SOURCE else None)
        if market["slug"] in slugs or not polygon.is_valid or polygon.is_empty:
            raise ValueError("Invalid or duplicate Hawaii CDP boundary")
        slugs.add(market["slug"])
    print(f"Reproduced {len(places)} official Hawaii CDP population records and validated {len(slugs)} unique actual TIGER 2020 boundaries.")

if __name__ == "__main__":
    main()
