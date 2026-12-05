import json
import unittest
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch
from urllib.error import HTTPError

from ingest import encode, make_artifacts
from ticketmaster_events import TicketmasterError
from town_publication import BUCKET, INDEX_PATH, enrich_snapshot, expire_stored_events, manifest_path, update_sitemap

MARKET = {"slug": "test-town-fl", "geoid": "1200010", "name": "Test Town", "state": "FL"}
RECORDS = [{"id": "node-42", "name": "Flower shop", "address": {"line1": "1 Main St"},
            "website": None, "phone": None, "lat": 28, "lon": -80, "source_url": None, "categories": ["retail"]}]
DATE = "2026-12-07T12:00:00+00:00"
FEED = {"radius_miles": 45, "fetched_at": "2026-12-06T12:00:00+00:00", "expires_at": DATE, "events": [
    {"id": "event_1", "title": "Concert", "local_date": "2026-12-25", "venue": "Venue", "city": "Near Town",
     "state": "FL", "info_url": "https://ticketmaster.com/event/example"}]}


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
                self.assertTrue(enrich_snapshot(snapshot, None, directory, api_key="fixture", events_allowed=True))
            manifest = json.loads((directory / "public" / manifest_path(MARKET["slug"])).read_bytes())
            self.assertEqual(manifest["town_events"]["expires_at"], DATE)
            self.assertIn("Events Near Test Town, FL", manifest["town_page"]["html"])
            self.assertIn("Concert", manifest["town_page"]["html"])
            self.assertNotIn("Concert", manifest["town_page"]["expired_html"])
            self.assertIn("/store/confirmed-flowers", manifest["town_page"]["html"])
            self.assertNotIn("Claim This Business", manifest["town_page"]["html"])
            self.assertIn("retail", manifest["categories"])

    def test_missing_key_and_provider_error_do_not_stop_publication(self):
        for key in ("", "fixture"):
            with TemporaryDirectory() as tmp, patch("town_publication.fetch_town_events", side_effect=TicketmasterError("failed")) as fetch:
                directory = Path(tmp)
                snapshot = self.snapshot(directory)
                self.assertTrue(enrich_snapshot(snapshot, None, directory, api_key=key, events_allowed=True))
                self.assertEqual(fetch.call_count, int(bool(key)))
                self.assertNotIn("town_events", snapshot[2])
                self.assertIn("Claim This Business", snapshot[2]["town_page"]["expired_html"])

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

    def test_cleanup_drops_only_expired_ticket_data(self):
        storage = Mock()
        storage.read.return_value = encode({"town_events": FEED, "town_page": {"html": "active", "expired_html": "fallback"},
                                            "categories": {"retail": {}}})
        deadlines = {MARKET["slug"]: DATE, "later-town-fl": "2026-12-10T12:00:00+00:00"}
        expire_stored_events(storage, deadlines, datetime(2026, 12, 8, tzinfo=timezone.utc))
        self.assertNotIn(MARKET["slug"], deadlines)
        self.assertIn("later-town-fl", deadlines)
        self.assertEqual(json.loads(storage.write.call_args.args[2]),
                         {"town_page": {"expired_html": "fallback"}, "categories": {"retail": {}}})
