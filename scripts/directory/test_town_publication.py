import json
import unittest
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch
from urllib.error import HTTPError

from ingest import encode, make_artifacts
from town_publication import BUCKET, INDEX_PATH, enrich_snapshot, expire_stored_events, manifest_path, refresh_due_guides, update_sitemap

MARKET = {"slug": "test-town-fl", "geoid": "1200010", "name": "Test Town", "state": "FL", "boundary_vintage": 2025}
RECORDS = [{"id": "node-42", "name": "Flower shop", "address": {"line1": "1 Main St"},
            "website": None, "phone": None, "lat": 28, "lon": -80, "source_url": None, "categories": ["retail"]},
           {"id": "node-12", "name": "Central Park", "address": {"line1": "2 Park St"},
            "website": None, "phone": None, "lat": 28, "lon": -80, "source_url": "https://www.openstreetmap.org/node/12",
            "categories": ["things-to-do"], "local_venue": "Park", "guide_only": True}]
DATE = "2026-12-07T12:00:00+00:00"
FEED = {"fetched_at": "2026-12-06T12:00:00+00:00", "expires_at": DATE, "events": [
    {"id": "event_1", "title": "Concert", "local_date": "2026-12-25", "venue": "Venue", "city": "Test Town",
     "state": "FL", "source": "Community submission", "info_url": "https://example.org/calendar/concert"}]}


class TownPublicationTests(unittest.TestCase):
    def snapshot(self, directory):
        artifacts, manifest, records = make_artifacts(MARKET, RECORDS, DATE)
        (directory / "public" / manifest_path(MARKET["slug"])).parent.mkdir(parents=True)
        return MARKET, artifacts, manifest, records, None

    def test_json_contains_the_crawlable_page_and_event_free_variant(self):
        with TemporaryDirectory() as tmp, patch("town_publication.fetch_town_events", return_value=FEED):
            directory = Path(tmp)
            snapshot = self.snapshot(directory)
            with patch("town_publication.approved_claims", return_value={"node-42": "/store/confirmed-flowers"}):
                self.assertTrue(enrich_snapshot(snapshot, None, directory))
            manifest = json.loads((directory / "public" / manifest_path(MARKET["slug"])).read_bytes())
            self.assertEqual(manifest["town_events"]["expires_at"], DATE)
            self.assertIn("Central Park", manifest["town_page"]["html"])
            self.assertEqual(manifest["town_venues"][0]["kind"], "Park")
            self.assertIn("Concert", manifest["town_page"]["html"])
            self.assertNotIn("Concert", manifest["town_page"]["expired_html"])
            self.assertIn("/store/confirmed-flowers", manifest["town_page"]["html"])
            self.assertNotIn("Claim This Business", manifest["town_page"]["html"])
            self.assertIn("retail", manifest["categories"])

    def test_empty_or_unavailable_sources_still_publish_real_places(self):
        for failure in (None, OSError("offline")):
            with TemporaryDirectory() as tmp, patch("town_publication.fetch_town_events",
                    return_value={"events": []}, side_effect=failure) as fetch:
                directory = Path(tmp)
                snapshot = self.snapshot(directory)
                self.assertTrue(enrich_snapshot(snapshot, None, directory))
                fetch.assert_called_once()
                self.assertNotIn("town_events", snapshot[2])
                self.assertIn("Claim This Business", snapshot[2]["town_page"]["expired_html"])
                self.assertIn("Central Park", snapshot[2]["town_page"]["expired_html"])

    def test_refresh_uses_verified_private_osm_source_without_refetching_it(self):
        storage = Mock()
        artifacts, manifest, records = make_artifacts(MARKET, RECORDS, DATE)
        manifest["town_page"] = {"expired_html": "existing"}
        storage.read.side_effect = [encode(manifest), records]
        due = {MARKET["slug"]: 1}
        deadlines = {}
        with patch("town_publication.approved_claims", return_value={}), patch(
                "town_publication.fetch_town_events", return_value=FEED):
            refresh_due_guides(storage, due, deadlines, now=20)
        self.assertEqual(deadlines, {MARKET["slug"]: DATE})
        self.assertEqual(due[MARKET["slug"]], 20 + 12 * 3600)
        written = json.loads(storage.write.call_args.args[2])
        self.assertIn("Concert", written["town_page"]["html"])
        self.assertEqual(written["categories"], manifest["categories"])

    def test_sitemap_merges_deduplicates_and_retries_if_write_fails(self):
        storage = Mock()
        storage.read.return_value = encode({"schema_version": 1, "towns": ["test-town-fl"]})
        pending = ["test-town-fl", "another-town-fl"]
        storage.write.side_effect = OSError("unavailable")
        with self.assertRaises(OSError):
            update_sitemap(storage, pending)
        self.assertTrue(pending)
        storage.write.side_effect = None
        update_sitemap(storage, pending)
        self.assertEqual(pending, [])
        args = storage.write.call_args.args
        self.assertEqual(args[:2], (BUCKET, INDEX_PATH))
        self.assertEqual(json.loads(args[2])["towns"], ["another-town-fl", "test-town-fl"])
        storage.read.side_effect = HTTPError("http://test", 404, "missing", {}, None)
        update_sitemap(storage, ["new-town-fl"])
        self.assertEqual(json.loads(storage.write.call_args.args[2])["towns"], ["new-town-fl"])

    def test_cleanup_drops_only_expired_events(self):
        storage = Mock()
        storage.read.return_value = encode({"town_events": FEED, "town_page": {"html": "active", "expired_html": "fallback"},
                                            "categories": {"retail": {}}})
        deadlines = {MARKET["slug"]: DATE, "later-town-fl": "2026-12-10T12:00:00+00:00"}
        expire_stored_events(storage, deadlines, datetime(2026, 12, 8, tzinfo=timezone.utc))
        self.assertNotIn(MARKET["slug"], deadlines)
        self.assertIn("later-town-fl", deadlines)
        self.assertEqual(json.loads(storage.write.call_args.args[2]),
                         {"town_page": {"expired_html": "fallback"}, "categories": {"retail": {}}})
