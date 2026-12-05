from datetime import datetime, timezone
import json
from unittest import TestCase
from unittest.mock import Mock, patch

from powerhouse_spotlight import attach_spotlight, refresh_spotlights

NOW = datetime(2026, 12, 5, tzinfo=timezone.utc)
MARKET = {"slug": "ottumwa-ia", "name": "Ottumwa", "state": "IA"}
ID = "10000000-0000-4000-8000-000000000001"
BASE = {"market": MARKET, "version": "a" * 24, "schema_version": 1, "listing_count": 5,
        "town_events": {"events": []}, "categories": {"retail": {"count": 5}}}
DATA = {"products": [{"id": ID, "title": "A real local product", "image_url": "javascript:alert(1)",
                      "seller_id": "never exposed"}],
        "deals": [{"id": ID, "title": "Expired deal", "expires_at": "2026-12-04T22:00:00Z"},
                  {"id": ID, "title": "Live deal", "expires_at": "2026-12-06T22:00:00Z"}],
        "vehicles": [], "properties": [],
        "claims": [{"source_id": "node-12", "path": "/store/example"}, {"source_id": "node-13", "path": "//evil.test"}]}


class SpotlightPublicationTests(TestCase):
    @patch("powerhouse_spotlight.rpc", return_value=DATA)
    def test_new_metadata_is_read_only_additive_and_bounded(self, rpc):
        manifest = dict(BASE)
        storage = Mock()
        attach_spotlight(storage, MARKET, manifest, now=NOW)
        self.assertEqual({k: v for k, v in manifest.items() if k != "powerhouse_spotlight"}, BASE)
        spotlight = manifest["powerhouse_spotlight"]
        self.assertEqual(spotlight["claims"], {"node-12": "/store/example", "node-13": None})
        self.assertEqual(spotlight["products"], [{"id": ID, "title": "A real local product"}])
        self.assertEqual([event["title"] for event in spotlight["deals"]], ["Live deal"])
        self.assertEqual(spotlight["expires_at"], "2026-12-05T04:00:00+00:00")
        rpc.assert_called_once_with(storage, "directory_publisher_town_spotlight",
                                    {"p_market": "ottumwa-ia", "p_city": "Ottumwa", "p_state": "IA"})

    @patch("powerhouse_spotlight.rpc", side_effect=[["ottumwa-ia"], DATA])
    def test_rotation_refreshes_existing_manifests_without_replacing_other_fields(self, _rpc):
        storage = Mock()
        storage.read.return_value = json.dumps(BASE).encode()
        self.assertEqual(refresh_spotlights(storage, ""), "")
        (_, key, encoded), kw = storage.write.call_args
        self.assertEqual(key, "v1/ottumwa-ia/manifest.json")
        self.assertTrue(kw["manifest"])
        new = json.loads(encoded)
        self.assertEqual(new.pop("powerhouse_spotlight")["market"], "ottumwa-ia")
        self.assertEqual(new, BASE)
