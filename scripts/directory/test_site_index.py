import io
import json
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from site_index import ROOT, load_town, list_market_folders, publish_site_index, state_path


class FakeStorage:
    base = "https://example.test"
    headers = {"Authorization": "test"}

    def __init__(self):
        self.objects = {}
        self.writes = []

    def read(self, bucket, path, fresh=False):
        if path not in self.objects:
            raise HTTPError("https://example.test", 404, "missing", {}, io.BytesIO())
        return json.dumps(self.objects[path]).encode()

    def write(self, bucket, path, data, manifest=False):
        assert manifest
        self.writes.append(path)
        self.objects[path] = json.loads(data)

    def list_request(self, url, body, headers):
        params = json.loads(body)
        rows = [{"name": folder, "id": None} for folder in sorted({p.split("/")[1] for p in self.objects})]
        return json.dumps(rows[params["offset"]:params["offset"] + params["limit"]]).encode()

    def town(self, slug, state, name, count=50):
        self.objects[f"v1/{slug}/manifest.json"] = {
            "schema_version": 1, "market": {"slug": slug, "state": state, "name": name},
            "listing_count": count,
        }


class SiteIndexTests(unittest.TestCase):
    def test_first_publication_then_adds_new_town_and_state(self):
        storage = FakeStorage()
        storage.town("ottumwa-ia", "IA", "Ottumwa")
        storage.town("lake-city-fl", "FL", "Lake City")
        storage.town("unpublished-fl", "FL", "Unpublished", count=0)
        storage.objects["v1/partial-fl/data.json"] = {}
        with patch("site_index.request", storage.list_request):
            publish_site_index(storage)
            self.assertEqual(storage.objects[ROOT]["states"], {"FL": 1, "IA": 1})
            self.assertEqual(storage.objects[state_path("FL")]["towns"], [["lake-city", "Lake City"]])
            self.assertEqual(storage.writes[-1], ROOT)
            storage.writes.clear()
            storage.town("sebring-fl", "FL", "Sebring")
            storage.town("albany-ny", "NY", "Albany")
            publish_site_index(storage)
            self.assertEqual(storage.objects[ROOT]["states"], {"FL": 2, "IA": 1, "NY": 1})
            self.assertEqual(storage.objects[state_path("NY")]["towns"], [["albany", "Albany"]])
            self.assertNotIn(state_path("IA"), storage.writes)
            storage.writes.clear()
            publish_site_index(storage)
            self.assertEqual(storage.writes, [])

    def test_fully_paginates_and_does_not_treat_own_index_as_towns(self):
        storage = FakeStorage()
        for i in range(105):
            storage.town(f"town-{i}-fl", "FL", f"Town {i}")
        storage.objects[ROOT] = {}
        storage.objects[state_path("FL")] = {}
        storage.objects["v1/business-seo-sitemap-fl/manifest.json"] = {}
        storage.objects["v1/town-seo-preview-fl/manifest.json"] = {}
        storage.objects["v1/town-seo-nearby-fl/manifest.json"] = {}
        with patch("site_index.request", storage.list_request):
            self.assertEqual(list_market_folders(storage), {f"town-{i}-fl" for i in range(105)})

    def test_invalid_manifest_never_produces_a_city(self):
        storage = FakeStorage()
        storage.town("ottumwa-ia", "FL", "Ottumwa")
        self.assertIsNone(load_town(storage, "ottumwa-ia"))
