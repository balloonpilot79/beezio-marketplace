import json
import os
import re
import unittest
from io import BytesIO
from urllib.error import HTTPError
from unittest.mock import patch

from shapely.geometry import box

from ingest import (
    CATEGORIES, DirectoryStorage, OVERPASS_ATTEMPTS, OVERPASS_BATCH_SIZE, OVERPASS_HTTP_TIMEOUT,
    OVERPASS_QUERY_TIMEOUT, STORAGE_SETTINGS, fetch_overpass, fetch_overpass_batch, main, make_artifacts,
    normalize, overpass_queries, publish,
)
from markets import FIRST_PULL, eligible_places

MARKET = {"id": "place-1960465", "geoid": "1960465", "slug": "ottumwa-ia", "name": "Ottumwa", "state": "IA"}
NOW = "2026-12-04T15:00:00+00:00"


class DirectoryPilotTests(unittest.TestCase):
    def test_new_towns_capture_real_local_venues_without_changing_pilots(self):
        rows = {"elements": [
            {"type": "node", "id": 1, "lat": 41.0, "lon": -92.0,
             "tags": {"name": "Central Park", "leisure": "park"}},
            {"type": "node", "id": 2, "lat": 41.0, "lon": -92.0,
             "tags": {"name": "Farmers Market", "amenity": "marketplace"}},
            {"type": "node", "id": 3, "lat": 41.0, "lon": -92.0,
             "tags": {"name": "Community Center", "amenity": "community_centre"}},
            {"type": "node", "id": 4, "lat": 41.0, "lon": -92.0,
             "tags": {"name": "Private Park", "leisure": "park", "access": "private"}},
        ]}
        boundary = box(-93.0, 40.0, -91.0, 42.0)
        self.assertEqual(normalize(rows, MARKET, boundary, NOW, guide_venues=True), [])
        result = normalize(rows, {**MARKET, "slug": "test-town-ia"}, boundary, NOW, guide_venues=True)
        self.assertEqual({row["name"]: row["local_venue"] for row in result},
                         {"Central Park": "Park", "Farmers Market": "Public market",
                          "Community Center": "Community center"})
        self.assertTrue(all(row["categories"] == ["things-to-do"] for row in result))
        packs, manifest, _ = make_artifacts({**MARKET, "slug": "test-town-ia"}, result, NOW)
        self.assertEqual(packs, {})
        self.assertEqual(manifest["listing_count"], 0)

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

    def test_lodging_tags_take_precedence_over_on_site_dining(self):
        tags = [
            {"name": "Motor Inn", "tourism": "motel", "amenity": "restaurant"},
            {"name": "Guest House", "tourism": "guest_house", "amenity": "bar"},
            {"name": "Town Lodge", "amenity": "lodging"},
            {"name": "Alpine Inn", "amenity": "bar"},
        ]
        elements = [
            {"type": "node", "id": index, "lat": 41, "lon": -92, "tags": values}
            for index, values in enumerate(tags, start=1)
        ]
        rows = normalize({"elements": elements}, MARKET, box(-93, 40, -91, 42), NOW)
        categories = {row["name"]: row["categories"] for row in rows}
        self.assertEqual(categories, {
            "Motor Inn": ["things-to-do"], "Guest House": ["things-to-do"],
            "Town Lodge": ["things-to-do"], "Alpine Inn": ["restaurants"],
        })

    def test_incomplete_overpass_and_empty_results_leave_prior_snapshot_alone(self):
        with self.assertRaisesRegex(ValueError, "incomplete"):
            normalize({"remark": "timeout", "elements": []}, MARKET, box(-93, 40, -91, 42), NOW)
        with self.assertRaisesRegex(ValueError, "Empty market"):
            make_artifacts(MARKET, [], NOW)

    def test_overpass_batches_cover_every_category_without_combining_large_groups(self):
        batches = list(overpass_queries(box(-93, 40, -91, 42)))
        self.assertEqual(len(batches), len({label for label, _ in batches}))
        self.assertGreater(sum(label.startswith("retail ") for label, _ in batches), 1)
        actual = set()
        for label, query in batches:
            self.assertIn(f"[timeout:{OVERPASS_QUERY_TIMEOUT}]", query)
            self.assertIn("(40.000000,-93.000000,42.000000,-91.000000)", query)
            matches = re.findall(r'\["name"\]\["(\w+)"~"\^\(([^)]+)\)\$"\]', query)
            category = label.split(" #")[0]
            self.assertLessEqual(sum(len(values.split("|")) for _, values in matches), OVERPASS_BATCH_SIZE)
            actual.update((category, tag, value) for tag, values in matches for value in values.split("|"))
        expected = {(category, tag, value) for tag, groups in CATEGORIES.items()
                    for category, values in groups.items() for value in values}
        self.assertEqual(actual, expected)

    @patch("ingest.time.sleep")
    @patch("ingest.request")
    def test_overpass_retries_invalid_json_and_partial_results(self, request, sleep):
        request.side_effect = [b"<html>overloaded</html>", b'{"remark":"timed out","elements":[]}',
                               b'{"elements":[{"type":"node","id":11}]}']
        result = fetch_overpass_batch("https://example.test/api", "retail #1", "query")
        self.assertEqual(result, [{"type": "node", "id": 11}])
        self.assertEqual(request.call_count, OVERPASS_ATTEMPTS)
        self.assertEqual(sleep.call_count, 2)
        self.assertTrue(all(call.kwargs == {"attempts": 1, "timeout": OVERPASS_HTTP_TIMEOUT}
                            for call in request.call_args_list))

    @patch("ingest.time.sleep")
    @patch("ingest.request")
    def test_overpass_honors_rate_limit_and_fails_closed(self, request, sleep):
        request.side_effect = [HTTPError("https://example.test/api", 429, "rate limit",
                                         {"Retry-After": "12"}, BytesIO()), b"{}", b'{"elements":']
        with self.assertRaisesRegex(ValueError, "retail #1 failed after 3 attempts"):
            fetch_overpass_batch("https://example.test/api", "retail #1", "query")
        self.assertGreaterEqual(sleep.call_args_list[0].args[0], 12)

    @patch("ingest.time.sleep")
    @patch("ingest.request")
    def test_backend_error_can_use_independent_fallback(self, request, sleep):
        request.side_effect = [b"<html>runtime error</html>", b'{"elements":[]}']
        result = fetch_overpass_batch("https://example.test/api", "retail #1", "query", "https://backup.test/api")
        self.assertEqual(result, [])
        self.assertEqual([call.args[0] for call in request.call_args_list],
                         ["https://example.test/api", "https://backup.test/api"])

    @patch("ingest.request")
    def test_verification_bypasses_cache_for_overwritten_manifest(self, request):
        request.side_effect = [b'{"access_token":"test"}', b'{"ok":true}', b'new']
        with patch.dict(os.environ, dict.fromkeys(STORAGE_SETTINGS, "test")):
            DirectoryStorage().write("directory-source", "rollout/v1/checkpoint.json", b"new", manifest=True)
        self.assertIn("checkpoint.json?cacheNonce=", request.call_args.args[0])

    @patch("ingest.time.sleep")
    @patch("ingest.fetch_overpass_batch")
    def test_overlapping_batches_keep_latest_osm_version(self, batch, sleep):
        batch.side_effect = [[{"type": "node", "id": 11, "version": 2}],
                             [{"type": "node", "id": 11, "version": 3},
                              {"type": "way", "id": 11, "version": 1}]]
        with patch("ingest.overpass_queries", return_value=[("one", "q"), ("two", "q")]):
            result = fetch_overpass(box(-93, 40, -91, 42), "ottumwa-ia")
        self.assertEqual(len(result["elements"]), 2)
        self.assertEqual(result["elements"][0]["version"], 3)

    @patch("ingest.publish")
    @patch("ingest.build_snapshot")
    def test_all_pilot_markets_are_validated_before_publishing(self, build, publish_snapshot):
        build.side_effect = [("ottumwa snapshot",), ("daytona snapshot",), ValueError("partial Fort Lauderdale")]
        argv = ["ingest.py", "--market", "pilot", "--output", "unused", "--publish"]
        with patch("sys.argv", argv), patch.dict(os.environ, dict.fromkeys(STORAGE_SETTINGS, "test")):
            with self.assertRaisesRegex(ValueError, "partial Fort Lauderdale"):
                main()
        self.assertEqual(tuple(call.args[0] for call in build.call_args_list), FIRST_PULL)
        publish_snapshot.assert_not_called()

    @patch("ingest.DirectoryStorage")
    def test_large_count_drop_cannot_write_any_objects(self, storage):
        storage.return_value.read.return_value = json.dumps({"listing_count": 100, "fetched_at": NOW, "market": MARKET})
        with self.assertRaisesRegex(ValueError, "30%"):
            publish(MARKET, {}, {"listing_count": 69, "fetched_at": NOW}, b"[]", b"{}")
        storage.return_value.write.assert_not_called()


if __name__ == "__main__":
    unittest.main()
