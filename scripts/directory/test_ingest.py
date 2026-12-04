import json
import unittest
from unittest.mock import patch

from shapely.geometry import box

from ingest import make_artifacts, normalize, publish
from markets import eligible_places

MARKET = {"id": "place-1960465", "slug": "ottumwa-ia", "name": "Ottumwa", "state": "IA"}
NOW = "2026-12-04T15:00:00+00:00"


class DirectoryPilotTests(unittest.TestCase):
    def test_inclusive_population_and_only_whole_incorporated_places(self):
        census = b"""SUMLEV,STATE,PLACE,FUNCSTAT,NAME,POPESTIMATE2025
162,19,10000,A,Included city,10000
162,19,10001,A,Small city,9999
157,19,10000,A,Included city part,10000
162,19,10002,A,Metro city (balance),20000
162,72,10003,A,Excluded territory,20000
"""
        self.assertEqual(list(eligible_places(census)), ["1910000"])

    def test_scope_deduplication_and_public_projection(self):
        approved = {"type": "node", "id": 11, "lat": 41.0, "lon": -92.0, "tags": {
            "name": "Test Restaurant", "amenity": "restaurant", "contact:email": "private@example.org",
            "website": "javascript:alert(1)",
        }}
        payload = {"elements": [approved, approved, {**approved, "id": 12, "lat": 43},
                                {**approved, "id": 13, "tags": {**approved["tags"], "access": "private"}}]}
        records = normalize(payload, MARKET, box(-93, 40, -91, 42), NOW)
        artifacts, manifest, source = make_artifacts(MARKET, records, NOW)
        self.assertEqual(manifest["listing_count"], 1)
        self.assertEqual(len(artifacts), 1)
        listing = json.loads(next(iter(artifacts.values())))[0]
        self.assertEqual(listing["id"], "node-11")
        self.assertIsNone(listing["website"])
        self.assertNotIn(b"private@example.org", source)
        self.assertNotIn("osm_version", listing)

    def test_incomplete_overpass_and_empty_results_leave_prior_snapshot_alone(self):
        with self.assertRaisesRegex(ValueError, "incomplete"):
            normalize({"remark": "timeout", "elements": []}, MARKET, box(-93, 40, -91, 42), NOW)
        with self.assertRaisesRegex(ValueError, "Empty market"):
            make_artifacts(MARKET, [], NOW)

    @patch("ingest.DirectoryStorage")
    def test_large_count_drop_cannot_write_any_objects(self, storage):
        storage.return_value.read.return_value = json.dumps({"listing_count": 100, "fetched_at": NOW})
        with self.assertRaisesRegex(ValueError, "30%"):
            publish(MARKET, {}, {"listing_count": 69, "fetched_at": NOW}, b"[]", b"{}")
        storage.return_value.write.assert_not_called()


if __name__ == "__main__":
    unittest.main()
