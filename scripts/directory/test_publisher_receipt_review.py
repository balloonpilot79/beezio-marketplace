import json, tempfile, unittest
from pathlib import Path
from unittest.mock import patch

from incremental_public_mirror import bootstrap, digest, read_sealed
from ingest import encode, publish
from markets import VINTAGE
from rollout import run, CHECKPOINT
from site_index import publish_site_index
from test_incremental_rollout_candidate import VerifiedFixtureStorage, market, snapshot
from publisher_receipt_review import FixtureReceiptObserver, ReviewHold, check_catalog

class FixtureStorage(VerifiedFixtureStorage):
    fixture_review_only = True

class PublisherReceiptReviewTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.old = market("Prior Fixture", "1911111", "IA")
        self.new = market("New Fixture", "1922222", "IA")
        self.other = market("Other Fixture", "1933333", "IA")
        self.storage = self.seed()
        self.prior = self.root/"prior"
        public = self.root/"public/v1"
        for (bucket,path),body in self.storage.values.items():
            if bucket=="directory-public" and path.startswith("v1/"):
                q=public/path[3:];q.parent.mkdir(parents=True,exist_ok=True);q.write_bytes(body)
        bootstrap(public,self.prior)
        self.meta,self.files=read_sealed(self.prior,"inventory")
        self.catalog=self.root/"catalog.json"
        self.catalog.write_bytes(encode({"schema":1,"source":"https://beezio.co/sitemap.xml",
            "sourceSha256":"a"*64,"verifiedAt":"2026-12-30T00:00:00Z","expiresAt":"2027-01-08T00:00:00Z",
            "paths":["/store/fixture-shop"]}))
        self.hashes=dict(inventory_sha=digest((self.prior/"inventory.json").read_bytes()),
                         mirror_index_sha=digest((self.prior/"mirror/index.json").read_bytes()),
                         catalog_sha=digest(self.catalog.read_bytes()))

    def tearDown(self):
        self.tmp.cleanup()

    def seed(self):
        storage=FixtureStorage()
        with patch("indexnow.configured_key",return_value=None):
            publish(*snapshot(self.old,"2026-12-30T00:00:00Z"),storage=storage)
            publish_site_index(storage,{self.old["slug"]})
        storage.values[("directory-source",CHECKPOINT)]=encode({"schema":3,"vintage":VINTAGE,"runs":1,
            "markets":{self.old["geoid"]:{"next_attempt":2147483647}}})
        storage.calls.clear()
        return storage

    def observer(self,storage=None,before=0,work="work",**kwargs):
        return FixtureReceiptObserver(storage or self.storage,self.prior,self.catalog,self.root/work,
            **self.hashes,observed_at="2026-12-31T01:00:00Z",attempted_today_before=before,
            fixture_review=True,**kwargs)

    def run_fixture(self, storage, obs=None, selected=None, fail_geoid=None):
        choices={m["geoid"]:m for m in (self.new,self.other)}
        selected=list(choices) if selected is None else selected
        # Actual run() guard verifies registry size; only the injected fixture
        # selected GEOIDs are eligible for load_place/build_snapshot.
        places={f"19{i:05d}":{"population":12000,"state_fips":"19","name":"fixture-unselected"} for i in range(1000)}
        places.update({g:{"population":m["population"],"state_fips":g[:2],"name":m["name"]+" city"}
                       for g,m in choices.items()})
        def load(g,*args):
            if g==fail_geoid:raise ValueError("synthetic boundary failure")
            return choices[g],None
        def extracts(entries,*a,**kw):
            return [(m,b,{"fixture":True}) for m,b in entries]
        def build(slug,*a,**kw):
            return snapshot(next(m for m in choices.values() if m["slug"]==slug),"2026-12-31T00:00:00Z")
        with patch.dict("os.environ",{},clear=True), patch("rollout.load_national_places",return_value=places), \
             patch("rollout.select_batch",return_value=selected),patch("rollout.load_place",side_effect=load), \
             patch("extract.download_extract",return_value="fixture"),patch("extract.extract_markets",side_effect=extracts), \
             patch("rollout.build_snapshot",side_effect=build),patch("rollout.request",side_effect=AssertionError("network forbidden")), \
             patch("rollout.fetch_overpass",side_effect=AssertionError("network forbidden")), \
             patch("rollout.configured_key",return_value=None),patch("indexnow.configured_key",return_value=None):
            return run(3,self.root/"out",storage,delay=0,receipt_observer=obs)

    def terminal(self, storage):
        publish_site_index(storage,{self.old["slug"],self.new["slug"],self.other["slug"]})

    def assert_prior_unchanged(self):
        self.assertEqual(read_sealed(self.prior,"inventory"),(self.meta,self.files))
        self.assertEqual(digest(self.catalog.read_bytes()),self.hashes["catalog_sha"])

    def test_actual_rollout_and_terminal_fixture_calls_unchanged(self):
        control=self.seed()
        self.assertEqual(self.run_fixture(control),0)
        self.terminal(control)
        ob=self.observer()
        self.assertEqual(self.run_fixture(self.storage,ob),0)
        result=ob.finalize(self.terminal,self.storage,self.root/"review")
        self.assertEqual(result["status"],"candidate-ready")
        self.assertEqual(result["town_count"],3)
        self.assertEqual(result["new_to_mirror"],2)
        self.assertEqual(result["catalog"],{"sha256":self.hashes["catalog_sha"],"stores":1,"products":0})
        self.assertEqual(result["daily_attempt_limit"],36)
        self.assertEqual(self.storage.calls,control.calls)  # same provider operations; no extra GET
        _, files=read_sealed(self.root/"review/verified-candidate/generation","inventory")
        for k,v in self.files.items():
            if k.startswith(self.old["slug"]+"/") or k.startswith("town-seo-preview-"+self.old["slug"]+"/"):
                self.assertEqual(files[k],v)
        self.assert_prior_unchanged()

    def test_known_failed_attempt_holds_no_terminal_call(self):
        ob=self.observer()
        self.assertEqual(self.run_fixture(self.storage,ob,fail_geoid=self.new["geoid"]),1)
        result=ob.finalize(lambda _:self.fail("terminal must not be called"),self.storage,self.root/"review")
        self.assertEqual(result["release_gate"],"rollout-or-capture-incomplete")
        self.assertFalse((self.root/"review/verified-candidate").exists())
        self.assert_prior_unchanged()

    def test_publisher_partial_write_or_missing_capture_holds(self):
        self.storage.fail="v1/town-seo-preview-"+self.new["slug"]+"/manifest.json"
        ob=self.observer()
        self.run_fixture(self.storage,ob)
        result=ob.finalize(lambda _:self.fail("terminal must not be called"),self.storage,self.root/"review")
        self.assertEqual(result["status"],"held")
        self.assertFalse((self.root/"review/verified-candidate").exists())
        self.assert_prior_unchanged()

    def test_duplicate_and_day_cap_fail_before_publisher(self):
        ob=self.observer(before=35)
        with self.assertRaisesRegex(ReviewHold,"daily-attempt-limit"):self.run_fixture(self.storage,ob)
        self.assertFalse(any(x[0]=="write" for x in self.storage.calls))
        ob=self.observer(work="another")
        with self.assertRaisesRegex(ReviewHold,"invalid-or-duplicate-selection"):
            self.run_fixture(self.storage,ob,[self.new["geoid"],self.new["geoid"]])

    def test_replay_reservation_and_finalize_rejected(self):
        ob=self.observer();self.run_fixture(self.storage,ob)
        fresh=self.observer()
        with self.assertRaises(ValueError):self.run_fixture(self.storage,fresh)
        ob.finalize(self.terminal,self.storage,self.root/"review")
        with self.assertRaisesRegex(ReviewHold,"repeated"):ob.finalize(self.terminal,self.storage,self.root/"another")

    def test_terminal_missing_town_holds_generation(self):
        ob=self.observer();self.run_fixture(self.storage,ob)
        result=ob.finalize(lambda s:publish_site_index(s,{self.old["slug"],self.new["slug"]}),
                           self.storage,self.root/"review")
        self.assertEqual(result["status"],"held")
        self.assertFalse((self.root/"review/verified-candidate").exists())
        self.assert_prior_unchanged()

    def test_catalog_mutation_blocks_candidate(self):
        ob=self.observer();self.run_fixture(self.storage,ob)
        self.catalog.write_bytes(self.catalog.read_bytes()+b" ")
        result=ob.finalize(lambda _:self.fail("terminal must not be called"),self.storage,self.root/"review")
        self.assertEqual(result["release_gate"],"catalog-receipt-sha-changed")
        self.assertFalse((self.root/"review/verified-candidate").exists())

    def test_packed_shard_corruption_detected_before_provider(self):
        shard=next(p for p in (self.prior/"mirror").rglob("*.json") if p.name!="index.json")
        shard.write_bytes(shard.read_bytes()+b" ")
        with self.assertRaisesRegex(ReviewHold,"prior-packed-shard-changed"):self.observer()

    def test_catalog_expiry_blocks_before_provider(self):
        with self.assertRaisesRegex(ReviewHold,"catalog-receipt-expired"):
            check_catalog(self.catalog,self.hashes["catalog_sha"],__import__("datetime").datetime.fromisoformat("2027-01-08T00:00:00+00:00"))

    def test_non_fixture_storage_blocked_before_network(self):
        ob=self.observer()
        with patch("rollout.load_national_places",side_effect=AssertionError("provider invoked")):
            with self.assertRaisesRegex(ReviewHold,"non-fixture"):run(3,self.root/"out",VerifiedFixtureStorage(),receipt_observer=ob)

if __name__=="__main__":unittest.main()
