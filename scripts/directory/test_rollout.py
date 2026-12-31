import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from extract import download_extract
from markets import market_slug
from rollout import FLORIDA_PRIORITY, run, select_batch


class DirectoryRolloutTests(unittest.TestCase):
    def test_named_florida_cities_lead_the_rest_of_the_country(self):
        other = ("1960465", "0100001", "1200010", "1216525")
        places = {geoid: {"population": 10_000} for geoid in (*other, *FLORIDA_PRIORITY)}
        checkpoint = {"markets": {}, "runs": 0}
        self.assertEqual(select_batch(places, checkpoint, 3, 100), list(FLORIDA_PRIORITY[:3]))
        for city in FLORIDA_PRIORITY:
            checkpoint["markets"][city] = {"next_attempt": 200}
        self.assertEqual(select_batch(places, checkpoint, 3, 100), ["1200010", "1216525"])
        for city in ("1200010", "1216525"):
            checkpoint["markets"][city] = {"next_attempt": 200}
        self.assertEqual(select_batch(places, checkpoint, 3, 100), ["0100001", "1960465"])

    def test_coverage_first_selects_one_town_per_missing_state(self):
        places = {
            "0200001": {"population": 15_000}, "0200002": {"population": 80_000},
            "1000001": {"population": 20_000}, "1000002": {"population": 140_000},
            "1900001": {"population": 25_000}, "3100001": {"population": 50_000},
            "1200001": {"population": 12_000},
        }
        checkpoint = {"markets": {}, "runs": 0}
        covered = {"IA", "FL"}
        self.assertEqual(select_batch(places, checkpoint, 3, 100, covered),
                         ["0200002", "1000001", "3100001"])
        checkpoint["markets"]["0200002"] = {"next_attempt": 200}
        self.assertEqual(select_batch(places, checkpoint, 3, 100, covered)[0], "0200001")
        self.assertEqual(select_batch(places, checkpoint, 3, 100, covered | {"AK"})[:2],
                         ["1000001", "3100001"])
        self.assertEqual(len(select_batch(places, checkpoint, 2, 100, covered)), 2)

    @patch("extract.osmium.io.Reader")
    @patch("extract.subprocess.run")
    def test_florida_archive_download_falls_back_and_records_provenance(self, curl, reader):
        with TemporaryDirectory() as directory:
            target = Path(directory)
            def transfer(args, **kwargs):
                if "--head" in args:
                    return SimpleNamespace(returncode=7, stdout="")
                self.assertIn("--retry", args)
                self.assertIn("download.openstreetmap.fr/", args[-1])
                Path(args[args.index("--output") + 1]).write_bytes(b"fixture")
                return SimpleNamespace(returncode=0)
            curl.side_effect = transfer
            reader.return_value = MagicMock()
            source = download_extract({"state": "FL"}, target)
            self.assertEqual(source["provider"], "OpenStreetMap France")
            self.assertTrue(source["source_url"].endswith("/us-south/florida.osm.pbf"))
            self.assertEqual((target / "florida.osm.pbf").read_bytes(), b"fixture")

    @patch("extract.osmium.io.Reader")
    @patch("extract.subprocess.run")
    @patch("extract.geofabrik_download")
    def test_resumes_partial_geofabrik_download_without_switching_providers(self, resolve, curl, reader):
        resolve.return_value = "https://download.geofabrik.de/north-america/us/florida/florida-261204.osm.pbf"
        with TemporaryDirectory() as directory:
            target = Path(directory)

            def transfer(args, **kwargs):
                self.assertEqual(args[-1], resolve.return_value)
                staged = Path(args[args.index("--output") + 1])
                if "--continue-at" not in args:
                    self.assertIn("900", args)
                    staged.write_bytes(b"partial")
                    return SimpleNamespace(returncode=28)
                self.assertEqual(args[args.index("--continue-at") + 1], "-")
                with staged.open("ab") as stream:
                    stream.write(b"-rest")
                return SimpleNamespace(returncode=0)

            curl.side_effect = transfer
            reader.return_value = MagicMock()
            source = download_extract({"state": "FL"}, target)
            self.assertEqual(source["provider"], "Geofabrik")
            self.assertEqual(curl.call_count, 2)
            self.assertEqual((target / "florida.osm.pbf").read_bytes(), b"partial-rest")

    def test_deferred_markets_do_not_block_first_attempts(self):
        places = {f"010000{key}": {"population": 10_000 + key} for key in range(1, 6)}
        checkpoint = {"runs": 4, "markets": {"0100001": {"next_attempt": 200}, "0100002": {"next_attempt": 99}}}
        self.assertEqual(select_batch(places, checkpoint, 3, 100), ["0100003", "0100004", "0100002"])
        self.assertEqual(select_batch(places, checkpoint, 3, 90), ["0100003", "0100004", "0100005"])

    def test_market_slug_matches_town_routes(self):
        self.assertEqual(market_slug("Coeur d’Alene", "ID"), "coeur-dalene-id")
        self.assertEqual(market_slug("Fort Lauderdale", "FL"), "fort-lauderdale-fl")

    def test_archive_failure_uses_bounded_fallback_and_stops_after_provider_failure(self):
        ids = ["1900001", "1900002", "1900003"]
        places = {key: {"population": 10000} for key in ids}
        checkpoint = {"markets": {}, "runs": 0}
        entries = [({"geoid": key, "slug": f"town-{i}-ia", "state": "IA"}, object()) for i, key in enumerate(ids)]
        with TemporaryDirectory() as directory, patch("rollout.request"), \
             patch("rollout.load_national_places", return_value={**places, **{f"05{i:05d}": {"population": 20000} for i in range(1000)}}), \
             patch("rollout.read_checkpoint", return_value=checkpoint), \
             patch("rollout.select_batch", return_value=ids), \
             patch("rollout.load_place", side_effect=entries), \
             patch("extract.download_extract", side_effect=ValueError("archive unavailable")), \
             patch("rollout.fetch_overpass", side_effect=[{"elements": [{"type": "node", "id": 1}]}, ValueError("provider deferred")]) as fetch, \
             patch("rollout.build_snapshot", return_value=None) as build:
            failures = run(3, Path(directory), delay=0)
        self.assertEqual(failures, 2)
        self.assertEqual(fetch.call_count, 2)
        self.assertTrue(all(call.kwargs["bounded"] for call in fetch.call_args_list))
        build.assert_called_once()
        self.assertEqual(build.call_args.kwargs["extracted"][2]["source_extract"]["provider"], "OpenStreetMap Overpass")
        self.assertEqual(set(checkpoint["markets"]), set(ids))
