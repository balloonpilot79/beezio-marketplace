import unittest

from test_site_index import FakeStorage
from town_seo import ROOT, preview_path, update_after_publication, geo_path

VERSION = "f" * 24
SLUG = "daytona-beach-fl"
MARKET = {"name": "Daytona Beach", "state": "FL", "slug": SLUG}


class TownSeoTests(unittest.TestCase):
    def setUp(self):
        self.storage = FakeStorage()
        self.rows = [{"id": f"node-{i}", "name": f"Store {i}",
                      "address": {"city": "Daytona Beach", "region": "FL", "line1": f"{i} Main Street"}}
                     for i in range(15)]
        self.path = f"{VERSION}/retail/1.json"
        self.manifest = {"schema_version": 1, "market": MARKET, "listing_count": 900,
                         "version": VERSION, "categories": {"retail": {"pages": [self.path]}}}

    def publish(self, rows):
        self.storage.objects[f"v1/{SLUG}/{self.path}"] = rows
        update_after_publication(self.storage, self.manifest)

    def test_actual_rows_written_before_sitemap(self):
        self.publish(self.rows)
        self.assertEqual(self.storage.writes, [preview_path(SLUG), ROOT])
        self.assertEqual(self.storage.objects[ROOT]["processed"], {SLUG: 1})
        self.assertEqual(len(self.storage.objects[preview_path(SLUG)]["rows"]), 15)

    def test_deep_automotive_category_cannot_hide_food_and_shops(self):
        groups = {"automotive": 40, "restaurants": 3, "retail": 3, "things-to-do": 2}
        categories = {}
        for group_num, (category, count) in enumerate(groups.items(), start=1):
            path = f"{VERSION}/{category}/1.json"
            categories[category] = {"pages": [path]}
            self.storage.objects[f"v1/{SLUG}/{path}"] = [
                {"id": f"node-{group_num * 100 + i}", "name": f"{category} store {i}",
                 "address": {"city": MARKET["name"], "region": MARKET["state"], "line1": f"{i} Main Street"}}
                for i in range(count)
            ]
        self.manifest["categories"] = categories
        update_after_publication(self.storage, self.manifest)
        rows = self.storage.objects[preview_path(SLUG)]["rows"]
        self.assertEqual(len(rows), 24)
        self.assertEqual([row[1] for row in rows[:4]], ["restaurants", "retail", "things-to-do", "automotive"])
        self.assertEqual(sum(row[1] == "restaurants" for row in rows), 3)
        self.assertEqual(self.storage.objects[ROOT]["processed"], {SLUG: 1})

    def test_duplicates_and_nonlocal_addresses_do_not_count(self):
        duplicate = {**self.rows[0], "id": "way-100"}
        out_of_town = {"id": "way-101", "name": "Elsewhere", "address": {"city": "Orlando", "region": "FL"}}
        self.publish(self.rows[:14] + [duplicate, out_of_town])
        self.assertEqual(self.storage.objects[ROOT]["processed"], {SLUG: 0})
        self.assertEqual(len(self.storage.objects[preview_path(SLUG)]["rows"]), 14)

    def test_previous_eligible_town_can_fall_below_threshold(self):
        self.publish(self.rows)
        self.publish(self.rows[:14])
        self.assertEqual(self.storage.objects[ROOT]["processed"], {SLUG: 0})
        self.assertEqual(self.storage.writes[-2:], [preview_path(SLUG), ROOT])

    def test_only_populated_towns_with_census_coordinates_join_nearby_shard(self):
        market = {**MARKET, "point": {"lat": 29.2, "lon": -81.03}}
        self.manifest["market"] = market
        self.publish(self.rows)
        path = geo_path("FL")
        self.assertEqual(self.storage.writes, [preview_path(SLUG), path, ROOT])
        self.assertEqual(self.storage.objects[path]["towns"], {SLUG: ["Daytona Beach", 29.2, -81.03]})
        self.publish(self.rows[:14])
        self.assertEqual(self.storage.objects[path]["towns"], {})

    def test_missing_category_page_never_updates_sitemap(self):
        with self.assertRaises(Exception):
            update_after_publication(self.storage, self.manifest)
        self.assertEqual(self.storage.writes, [])
