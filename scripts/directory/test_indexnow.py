import json
import os
import unittest
from unittest.mock import patch, MagicMock
from urllib.error import HTTPError
from copy import deepcopy

from indexnow import (changed_urls, configured_key, queue_publication, flush_pending,
    CHECKPOINT, PENDING, ORIGIN, ENDPOINT)
from test_site_index import FakeStorage

MARKET = {"slug": "example-town-ia", "name": "Example Town", "state": "IA", "geoid": "1900000"}
BASE = ORIGIN + "/directory/ia/example-town"
KEY = "fixture-key-only"
ACTIVE = {"INDEXNOW_ENABLED": "true", "INDEXNOW_KEY": KEY}

def row(n, **changes):
    return {"id": f"node-{n}", "name": f"Shop {n}",
            "address": {"city": MARKET["name"], "region": MARKET["state"], "line1": f"{n} Main Street"},
            **changes}

def snapshot(rows, version):
    path = f"{version}/retail/1.json"
    return {"schema_version": 1, "market": MARKET, "version": version,
            "fetched_at": version, "listing_count": len(rows), "categories": {"retail": {"pages":[path]}}}, {
            path: json.dumps(rows).encode()}

def response(url, body=b"", status=200):
    obj = MagicMock()
    obj.status = status
    obj.geturl.return_value = url
    obj.read.return_value = body
    obj.__enter__.return_value = obj
    return obj

class IndexNowTests(unittest.TestCase):
    def setUp(self):
        self.old, self.old_art = snapshot([row(n) for n in range(1, 16)], "a" * 24)
        self.storage = FakeStorage()
        self.storage.objects[CHECKPOINT] = {"schema":3, "markets":{"existing":{"next_attempt":1}}, "runs":42}
        for path, body in self.old_art.items():
            self.storage.objects[f"v1/{MARKET['slug']}/{path}"] = json.loads(body)

    def diff(self, rows, town_ready=True, business_ready=True, previous=True):
        next_manifest, next_art = snapshot(rows, "b" * 24)
        return changed_urls(self.old if previous else None, next_manifest, self.old_art.__getitem__,
                            next_art.__getitem__, town_ready=town_ready, business_ready=business_ready)

    def test_version_timestamp_and_unchanged_rows_never_resubmitted(self):
        self.assertEqual(self.diff([row(n) for n in range(1, 16)]), [])

    def test_new_canonical_urls_every_town_not_pilot_only(self):
        self.assertEqual(set(self.diff([row(n) for n in range(1, 16)],previous=False)),
                         {BASE, *[f"{BASE}/node-{n}" for n in range(1,16)]})

    def test_only_changed_businesses_and_town_add_remove_update(self):
        rows = [row(1, phone="555 0100")] + [row(n) for n in range(2, 15)] + [row(16)]
        self.assertEqual(set(self.diff(rows)), {BASE, BASE+"/node-1", BASE+"/node-15", BASE+"/node-16"})

    def test_thin_rows_removal_and_noindex_town(self):
        rows = [row(n) for n in range(1, 15)] + [row(15,address={"city":MARKET["name"], "region":MARKET["state"]})]
        # One old indexable business loses its address; town remains eligible by
        # existing town-preview rules, but the business leaves its sitemap.
        self.assertEqual(set(self.diff(rows)), {BASE, BASE+"/node-15"})
        self.assertEqual(set(self.diff([row(99)], previous=False)), {BASE + "/node-99"})
        self.assertEqual(set(self.diff([row(n) for n in range(1, 15)])), {BASE, BASE+"/node-15"})

    def test_missing_seo_write_does_not_queue_unverified_urls(self):
        rows = [row(1, phone="555 0100")] + [row(n) for n in range(2, 16)]
        self.assertEqual(self.diff(rows, town_ready=True, business_ready=False), [BASE])
        self.assertEqual(self.diff(rows, town_ready=False,business_ready=True), [BASE+"/node-1"])
        self.assertEqual(self.diff(rows, town_ready=False,business_ready=False), [])

    @patch.dict(os.environ, ACTIVE)
    def test_queue_deduplicates_and_preserves_existing_rollout_state(self):
        next_manifest, next_art = snapshot([row(1,phone="changed")] + [row(n) for n in range(2,16)], "b"*24)
        original = deepcopy(self.storage.objects[CHECKPOINT])
        for _ in range(2):
            queue_publication(self.storage,self.old,next_manifest,next_art,town_ready=True,business_ready=True)
        self.assertEqual(set(self.storage.objects[CHECKPOINT][PENDING]), {BASE,BASE+"/node-1"})
        self.assertEqual(self.storage.objects[CHECKPOINT]["markets"], original["markets"])
        self.assertEqual(self.storage.writes,[CHECKPOINT])
        # Scheduled rollout's own in-memory checkpoint contains the same
        # pending set even without additional storage operations.
        pending = original.setdefault(PENDING, [])
        queue_publication(self.storage,self.old,next_manifest,next_art,town_ready=True,business_ready=True,pending=pending)
        self.assertEqual(original[PENDING],self.storage.objects[CHECKPOINT][PENDING])
        self.assertEqual(self.storage.writes,[CHECKPOINT])

    @patch.dict(os.environ, ACTIVE)
    def test_actual_publish_queues_only_after_public_pointers_and_catalog(self):
        from ingest import publish
        from business_seo import state_path
        from town_seo import ROOT
        class PublisherStorage(FakeStorage):
            def write(self, bucket, path, data, manifest=False):
                self.writes.append(path)
                self.objects[path] = json.loads(data)
        storage = PublisherStorage()
        checkpoint_queue = []
        publish(MARKET, self.old_art, self.old, b"[]", None, storage=storage, indexnow_pending=checkpoint_queue)
        self.assertIn(f"v1/{MARKET['slug']}/manifest.json",storage.objects)
        self.assertEqual(storage.objects[state_path("IA")]["towns"][MARKET["slug"]],self.old["version"])
        self.assertEqual(storage.objects[ROOT]["processed"][MARKET["slug"]],1)
        self.assertEqual(set(checkpoint_queue),{BASE,*[f"{BASE}/node-{n}" for n in range(1,16)]})
        checkpoint_queue.clear()
        same, same_art=snapshot([row(n) for n in range(1,16)],"b"*24)
        publish(MARKET,same_art,same,b"[]",None,storage=storage,indexnow_pending=checkpoint_queue)
        self.assertEqual(checkpoint_queue,[])
        changed, changed_art=snapshot([row(1,phone="changed")]+[row(n) for n in range(2,16)],"c"*24)
        publish(MARKET,changed_art,changed,b"[]",None,storage=storage,indexnow_pending=checkpoint_queue)
        self.assertEqual(set(checkpoint_queue),{BASE,BASE+"/node-1"})

    @patch.dict(os.environ, {"INDEXNOW_ENABLED":"false","INDEXNOW_KEY":KEY})
    @patch("indexnow.urlopen")
    def test_disabled_is_noop_without_file_or_network(self, network):
        self.assertIsNone(configured_key())
        queue_publication(self.storage, None,self.old,self.old_art,town_ready=True,business_ready=True)
        self.assertEqual(flush_pending(self.storage),0)
        self.assertEqual(self.storage.writes,[])
        network.assert_not_called()

    @patch.dict(os.environ, ACTIVE)
    @patch("indexnow.urlopen")
    def test_key_verified_before_request_and_only_accepted_batch_removed(self, network):
        self.storage.objects[CHECKPOINT][PENDING]=[BASE,BASE+"/node-1"]
        key_url=ORIGIN+"/"+KEY+".txt"
        network.side_effect=[response(key_url,KEY.encode()),response(ENDPOINT,status=202)]
        self.assertEqual(flush_pending(self.storage),2)
        self.assertEqual(network.call_count,2)
        sent=network.call_args_list[1].args[0]
        self.assertEqual(sent.full_url,ENDPOINT)
        self.assertEqual(json.loads(sent.data),{"host":"beezio.co","key":KEY,"keyLocation":key_url,"urlList":[BASE,BASE+"/node-1"]})
        self.assertEqual(self.storage.objects[CHECKPOINT][PENDING],[])

    @patch.dict(os.environ, ACTIVE)
    @patch("indexnow.urlopen")
    def test_wrong_key_rate_limit_and_foreign_url_never_drop_pending_or_leak(self, network):
        key_url=ORIGIN+"/"+KEY+".txt"
        self.storage.objects[CHECKPOINT][PENDING]=[BASE]
        network.return_value=response(key_url,b"not ownership key")
        self.assertEqual(flush_pending(self.storage),0)
        self.assertEqual(network.call_count,1)
        network.reset_mock()
        network.side_effect=[response(key_url,KEY.encode()),HTTPError(ENDPOINT,429,"limited",{},None)]
        self.assertEqual(flush_pending(self.storage),0)
        self.assertEqual(self.storage.objects[CHECKPOINT][PENDING],[BASE])
        network.reset_mock()
        self.storage.objects[CHECKPOINT][PENDING]=["https://outside.example/path"]
        self.assertEqual(flush_pending(self.storage),0)
        network.assert_not_called()

    @patch.dict(os.environ, ACTIVE)
    @patch("indexnow.MAX_BATCH",1)
    @patch("indexnow.urlopen")
    def test_batch_bound_keeps_remaining_queue(self,network):
        self.storage.objects[CHECKPOINT][PENDING]=[BASE,BASE+"/node-1"]
        network.side_effect=[response(ORIGIN+"/"+KEY+".txt",KEY.encode()),response(ENDPOINT)]
        self.assertEqual(flush_pending(self.storage),1)
        self.assertEqual(self.storage.objects[CHECKPOINT][PENDING],[BASE+"/node-1"])
