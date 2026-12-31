import io
import unittest
import zipfile

import shapefile
from markets import VINTAGE, eligible_places, load_national_places, load_place
from hawaii_cdp import HAWAII_BOUNDARY_SOURCE, hawaii_places
from rollout import select_batch

NATIONAL = f"SUMLEV,STATE,PLACE,FUNCSTAT,NAME,STNAME,POPESTIMATE{VINTAGE}\n162,19,60465,A,Ottumwa city,Iowa,25000\n".encode()


def boundary_archive(geoid, name, mtfcc="G4210", funcstat="S"):
    """A single, in-memory, clockwise test polygon; never a published boundary."""
    shp, shx, dbf = io.BytesIO(), io.BytesIO(), io.BytesIO()
    with shapefile.Writer(shp=shp, shx=shx, dbf=dbf, shapeType=shapefile.POLYGON) as writer:
        for field, width in (("GEOID", 7), ("NAME", 100), ("MTFCC", 5), ("FUNCSTAT", 1)):
            writer.field(field, "C", size=width)
        writer.poly([[(-158.1, 21.3),(-158.1, 21.4),(-158, 21.4),(-158,21.3),(-158.1,21.3)]])
        writer.record(geoid, name, mtfcc, funcstat)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as archive:
        for suffix, file in (("shp", shp), ("shx", shx), ("dbf", dbf)):
            archive.writestr("tl_2020_15_place." + suffix, file.getvalue())
    return buf.getvalue()


class HawaiiCDPTests(unittest.TestCase):
    def test_gate_default_preserves_original_registry_exactly(self):
        self.assertEqual(load_national_places(lambda _: NATIONAL), eligible_places(NATIONAL))
        both = load_national_places(lambda _: NATIONAL, include_hawaii=True)
        self.assertEqual({k:v for k,v in both.items() if not k.startswith("15")}, eligible_places(NATIONAL))
        self.assertEqual(len(both) - len(eligible_places(NATIONAL)), 32)
        self.assertTrue(all(row["population"] >= 10_000 for row in hawaii_places().values()))

    def test_two_real_kailua_places_do_not_share_slug_or_geoid(self):
        places = hawaii_places()
        output = []
        for geoid, county, slug in (
            ("1523000", "15001", "kailua-hawaii-county-hi"),
            ("1523150", "15003", "kailua-honolulu-county-hi"),
        ):
            def read(url):
                self.assertEqual(url, HAWAII_BOUNDARY_SOURCE)
                return boundary_archive(geoid, "Kailua")
            market, shape = load_place(geoid, places, read)
            self.assertEqual(market["county_fips"], county)
            self.assertEqual(market["slug"], slug)
            self.assertEqual(market["id"], "place-" + geoid)
            self.assertEqual(market["population_vintage"], 2020)
            self.assertEqual(market["boundary_vintage"], 2020)
            self.assertNotIn("estimate_vintage", market)
            self.assertTrue(shape.is_valid and not shape.is_empty)
            output.append(market)
        self.assertNotEqual(output[0]["id"], output[1]["id"])
        self.assertNotEqual(output[0]["slug"], output[1]["slug"])

    def test_reject_wrong_class_wrong_status_or_wrong_name(self):
        places = hawaii_places()
        for name, mtfcc, funcstat in (("Kailua","G4110","A"),("Kailua","G4210","A"),("Wrong","G4210","S")):
            with self.subTest(name=name,mtfcc=mtfcc,funcstat=funcstat):
                with self.assertRaises(ValueError):
                    load_place("1523000", places, lambda _: boundary_archive("1523000",name,mtfcc,funcstat))

    def test_coverage_first_selects_real_mid_size_hawaii_cdp_within_batch_limit(self):
        places = hawaii_places()
        places["1900001"] = {"population": 20_000}
        places["3100001"] = {"population": 30_000}
        places["1200001"] = {"population": 15_000}
        checkpoint = {"markets": {}, "runs": 0}
        selected = select_batch(places, checkpoint, 3, 100, covered_states={"FL"})
        self.assertEqual(selected, ["1506290","1900001","3100001"])
        self.assertEqual(places[selected[0]]["name"], "East Honolulu")


if __name__ == "__main__":
    unittest.main()
