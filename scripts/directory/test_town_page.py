import json
from html.parser import HTMLParser
from urllib.parse import parse_qs, urlparse
import unittest

from town_page import render_town_page


class TownReader(HTMLParser):
    def __init__(self, page):
        super().__init__()
        self.sections = []
        self.links = []
        self.scripts = []
        self.script = False
        self.feed(page)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "section":
            self.sections.append(attrs["id"])
        if tag == "a":
            self.links.append(attrs["href"])
        if tag == "script":
            self.scripts.append({"attrs": attrs, "data": ""})
            self.script = True

    def handle_endtag(self, tag):
        if tag == "script":
            self.script = False

    def handle_data(self, data):
        if self.script:
            self.scripts[-1]["data"] += data


class TownPageTests(unittest.TestCase):
    market = {"slug": "ottumwa-ia", "name": "Ottumwa", "state": "IA"}
    records = [{"id": "node-1", "name": "Owner's Shop", "website": "https://example.com/",
                "address": {"line1": "7 Main Street", "postal_code": "52501"}},
               {"id": "node-2", "name": 'Unknown </script><script>alert(1)</script>', "website": "javascript:alert(1)"}]
    artifacts = {f'{"0" * 24}/retail/2.json': b'[{"id":"node-1"},{"id":"node-2"}]'}
    events = {
        "radius_miles": 45,
        "events": [{"title": 'Town Jazz </script><script>alert(1)</script>',
                    "start_datetime": "2026-12-20T01:00:00Z", "local_date": "2026-12-19",
                    "local_time": "19:00:00", "venue": "Local Hall",
                    "city": "Fairfield", "state": "IA", "street_address": "1 Main St",
                    "postal_code": "52556", "image_url": "https://example.com/concert.jpg",
                    "info_url": "https://calendar.example.org/event"}],
    }

    def test_event_cards_schema_and_claim_links_share_visible_html(self):
        page = render_town_page(self.market, self.records, self.events, artifacts=self.artifacts,
                                claimed={"node-1": "/store/owners-shop"})
        self.assertIn('href="https://beezio.co/towns/ottumwa-ia"', page)
        self.assertIn("Events Near Ottumwa, IA", page)
        self.assertIn("7:00 PM", page)
        self.assertLess(page.index("Town Jazz"), page.index("Hosting a local event"))
        parser = TownReader(page)
        self.assertEqual(parser.sections, ["events", "businesses"])
        self.assertIn("/promote?town=ottumwa-ia", parser.links)
        self.assertIn("/store/owners-shop", parser.links)
        claims = [parse_qs(urlparse(link).query) for link in parser.links if link.startswith("/business/claim?")]
        self.assertEqual(claims, [{"market": ["ottumwa-ia"], "listing": ["node-2"], "category": ["retail"], "page": ["2"]}])
        self.assertEqual(len(parser.scripts), 1)
        self.assertNotIn("javascript:", page)
        ld = json.loads(parser.scripts[0]["data"])
        self.assertEqual(ld["@context"], "https://schema.org")
        self.assertEqual(ld["@graph"][0]["@type"], "Store")
        self.assertEqual(ld["@graph"][0]["address"]["streetAddress"], "7 Main Street")
        occurrence = ld["@graph"][-1]
        self.assertEqual(occurrence["@type"], "Event")
        self.assertEqual(occurrence["location"]["address"]["addressLocality"], "Fairfield")
        self.assertEqual(occurrence["startDate"], "2026-12-20T01:00:00Z")

    def test_empty_events_keep_promoter_cta_and_businesses(self):
        page = render_town_page(self.market, self.records, None, artifacts=self.artifacts, claimed={"node-1": None})
        self.assertIn("No upcoming events have been verified", page)
        self.assertIn("Hosting a local event in Ottumwa?", page)
        self.assertIn("Owner&#x27;s Shop", page)
        self.assertNotIn("Town Jazz", page)
        self.assertEqual(page.count("Claim This Business"), 1)
        self.assertNotIn("Visit business profile", page)

    def test_sparse_events_add_verified_places_but_do_not_create_fake_events(self):
        venues = [{"name": "City Park", "kind": "Park", "address": {"line1": "100 Park Lane"}},
                  {"name": "City Park", "kind": "duplicate"},
                  {"name": "Community Center", "kind": "Community centre", "website": "javascript:alert(1)"}]
        page = render_town_page(self.market, self.records, self.events, artifacts=self.artifacts, venues=venues)
        parser = TownReader(page)
        self.assertIn("/promote?town=ottumwa-ia#share", parser.links)
        self.assertIn("Become a Ottumwa Promoter", page)
        self.assertIn("Monetize Your Community", page)
        self.assertIn("Sign Up to Become a Promoter", page)
        self.assertIn("qualifying marketplace sales", page)
        self.assertIn("/promoters?town=ottumwa-ia#local-referrals", parser.links)
        self.assertIn("Post it free &amp; earn as a Local Promoter", page)
        self.assertIn("Things to Do &amp; Local Venues", page)
        self.assertEqual(page.count("City Park"), 1)
        self.assertLess(page.index("<time "), page.index("Things to Do &amp; Local Venues"))
        self.assertNotIn("javascript:", page)
        ld = json.loads(parser.scripts[0]["data"])["@graph"]
        self.assertEqual(len([item for item in ld if item["@type"] == "Event"]), 1)
        self.assertNotIn("City Park", json.dumps(ld))

        rich = render_town_page(self.market, self.records, {**self.events, "events": self.events["events"] * 3},
                                artifacts=self.artifacts, venues=venues)
        self.assertNotIn("Things to Do &amp; Local Venues", rich)
        expired = render_town_page(self.market, self.records, None, artifacts=self.artifacts, venues=venues)
        self.assertIn("Community Center", expired)
        self.assertNotIn("<time ", expired)

    def test_invalid_market_slug_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "Invalid town slug"):
            render_town_page({**self.market, "slug": "../ottumwa-ia"}, [], None, artifacts={})


if __name__ == "__main__":
    unittest.main()
