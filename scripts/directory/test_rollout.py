import unittest

from markets import market_slug
from rollout import select_batch


class DirectoryRolloutTests(unittest.TestCase):
    def test_first_run_prioritizes_three_pilot_markets(self):
        places = {geoid: {"population": 10_000} for geoid in ("1960465", "1216525", "1224000", "0100001")}
        self.assertEqual(select_batch(places, {"markets": {}, "runs": 0}, 3, 100),
                         ["1960465", "1216525", "1224000"])

    def test_deferred_markets_do_not_block_first_attempts(self):
        places = {f"010000{key}": {"population": 10_000 + key} for key in range(1, 6)}
        checkpoint = {"runs": 4, "markets": {"0100001": {"next_attempt": 200}, "0100002": {"next_attempt": 99}}}
        self.assertEqual(select_batch(places, checkpoint, 3, 100), ["0100003", "0100004", "0100002"])
        self.assertEqual(select_batch(places, checkpoint, 3, 90), ["0100003", "0100004", "0100005"])

    def test_market_slug_matches_town_routes(self):
        self.assertEqual(market_slug("Coeur d’Alene", "ID"), "coeur-dalene-id")
        self.assertEqual(market_slug("Fort Lauderdale", "FL"), "fort-lauderdale-fl")
