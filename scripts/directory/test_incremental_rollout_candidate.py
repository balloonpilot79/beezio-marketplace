import json, subprocess, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from io import BytesIO

from ingest import make_artifacts, publish, encode
from incremental_public_mirror import bootstrap, capture_publish, capture_global, read_sealed, seal
from incremental_rollout_candidate import prepare_candidate, ReviewHold
from site_index import publish_site_index

class VerifiedFixtureStorage:
    """Exact readback storage simulation; never an HTTP transport."""
    def __init__(self):
        self.values={};self.calls=[];self.fail=None
    def read(self,bucket,path,*,fresh=False):
        self.calls.append(("read",bucket,path))
        if (bucket,path) not in self.values:
            raise HTTPError("https://fixture.invalid",404,"missing",{},BytesIO())
        return self.values[bucket,path]
    def write(self,bucket,path,data,*,manifest=False):
        self.calls.append(("write",bucket,path))
        if path==self.fail:raise OSError("fixture failure")
        self.values[bucket,path]=data

def market(name,geoid,state):
    return {"id":"place-"+geoid,"geoid":geoid,"state":state,"name":name,
            "slug":name.lower().replace(" ","-")+"-"+state.lower(),"population":12000,
            "state_fips":geoid[:2],"boundary_vintage":2025,"point":{"lat":41.0,"lon":-92.4}}

def snapshot(m,when,count=20,wrong=False,extra=False):
    rows=[]
    for n in range(1,count+1):
        ident=int(m["geoid"])*1000+n
        rows.append({"id":"node-"+str(ident),"name":"Synthetic Fixture "+str(n),
                     "address":{"city":"Wrong Town" if wrong and n==1 else m["name"],"region":m["state"],"line1":str(n)+" Main St","postal_code":None},
                     "website":None,"phone":None,"lat":41.0,"lon":-92.4,
                     "source_url":"https://www.openstreetmap.org/node/"+str(ident),
                     "categories":["restaurants" if n%2 else "retail"]})
    artifacts,manifest,source=make_artifacts(m,rows,when)
    if extra:
        k=next(iter(artifacts));data=json.loads(artifacts[k]);data[0]["private"]="forbidden";artifacts[k]=encode(data)
    return m,artifacts,manifest,source,b'{"private":"never capture source archive"}'

class CandidateTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name)
        self.receipts=self.root/"receipts";self.receipts.mkdir()
        self.storage=VerifiedFixtureStorage()
        self.old=market("Prior Fixture","1911111","IA")
        self.new=market("New Fixture","1922222","IA")
        self.other=market("Other Fixture","1233333","FL")
        self.registry=self.root/"registry.json"
        self.registry.write_bytes(encode({"vintage":2025,"places":[{"geoid":m["geoid"],"state_fips":m["state_fips"],"name":m["name"]+" city","population":m["population"]} for m in (self.old,self.new,self.other)]}))
        with patch("indexnow.configured_key",return_value=None):
            publish(*snapshot(self.old,"2026-12-30T00:00:00Z"),storage=self.storage)
            publish_site_index(self.storage,{self.old["slug"]})
        # Prior generation exact already-public bytes only; no private source.
        public=self.root/"seed/public/v1"
        for (bucket,path),body in self.storage.values.items():
            if bucket=="directory-public" and path.startswith("v1/"):
                out=public/path[3:];out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(body)
        self.prior=self.root/"generation-0";bootstrap(public,self.prior)
        self.prior_meta,self.prior_bytes=read_sealed(self.prior,"inventory")
    def tearDown(self):self.tmp.cleanup()
    def capture(self,m=None,seq=1,count=20,wrong=False,extra=False,when="2026-12-31T00:00:00Z"):
        m=m or self.new
        with patch("indexnow.configured_key",return_value=None):
            return capture_publish(publish,snapshot(m,when,count,wrong,extra),self.storage,self.receipts/f"receipt-{seq}",seq)
    def global_receipt(self,seq=2,include_new=True):
        names={self.old["slug"],self.new["slug"]} if include_new else {self.old["slug"]}
        return capture_global(lambda s:publish_site_index(s,names),self.storage,self.receipts/f"receipt-{seq}",seq)
    def batch(self,attempts=None,global_receipt="receipt-2",before=0,planner=None):
        attempts=attempts or [dict(geoid=self.new["geoid"],market=self.new,outcome="captured",receipt="receipt-1")]
        document={"schema":1,"mode":"fixture-review","observed_at":"2026-12-31T01:00:00Z",
                  "utc_day":"2026-12-31","attempted_today_before":before,"verified_new_today_before":0,
                  "attempts":attempts,"global_receipt":global_receipt}
        if planner is not None:document["planner"]=planner
        path=self.root/"batch.json";path.write_bytes(encode(document));return path
    def stage(self,batch=None):
        return prepare_candidate(self.prior,self.receipts,self.registry,batch or self.batch(),self.root/"candidate")
    def assert_prior_untouched(self):
        meta,files=read_sealed(self.prior,"inventory")
        self.assertEqual(meta,self.prior_meta);self.assertEqual(files,self.prior_bytes)
    def test_actual_publisher_capture_to_cli_and_unchanged_town_bytes(self):
        # Real ingest.publish + site_index entry logic, fixture transport only.
        self.assertFalse(self.capture().get("held"))
        self.global_receipt()
        batch=self.batch()
        proc=subprocess.run([sys.executable,str(Path(__file__).with_name("incremental_rollout_candidate.py")),
                             "--fixture-review","--previous",str(self.prior),"--receipts-root",str(self.receipts),
                             "--registry",str(self.registry),"--batch",str(batch),"--output",str(self.root/"candidate")],
                            capture_output=True,text=True,timeout=30)
        self.assertEqual(proc.returncode,0,proc.stderr)
        report=json.loads(proc.stdout)
        self.assertEqual(report["status"],"candidate-ready");self.assertEqual(report["new_to_local_mirror"],1)
        self.assertIsNone(report["first_time_publications_verified_by_candidate"])
        self.assertFalse(report["production_authorized"]);self.assertEqual(report["network_reads_added"],0)
        self.assertEqual(report["accepted"][0]["category_entries"],{"restaurants":10,"retail":10})
        meta,files=read_sealed(self.root/"candidate/generation","inventory")
        self.assertEqual(len(meta["towns"]),2)
        for k,v in self.prior_bytes.items():
            if k.startswith(self.old["slug"]+"/") or k.startswith("town-seo-preview-"+self.old["slug"]+"/"):self.assertEqual(files[k],v)
        self.assertTrue(all(b"never capture source archive" not in b for b in files.values()))
        self.assert_prior_untouched()
    def test_success_and_source_failure_report_without_filler(self):
        self.capture();self.global_receipt()
        attempts=[dict(geoid=self.new["geoid"],market=self.new,outcome="captured",receipt="receipt-1"),
                  dict(geoid=self.other["geoid"],outcome="failed",reason="source-unavailable")]
        report=self.stage(self.batch(attempts))
        self.assertEqual(report["status"],"candidate-ready");self.assertEqual(report["attempted_this_batch"],2)
        self.assertEqual(report["new_to_local_mirror"],1);self.assertEqual(report["exceptions"][0]["reason"],"source-unavailable")
        _,files=read_sealed(self.root/"candidate/generation","inventory")
        self.assertFalse(any(self.other["slug"] in k for k in files))
    def test_wrong_city_holds_without_candidate(self):
        self.capture(wrong=True);self.global_receipt()
        report=self.stage()
        self.assertEqual(report["status"],"held");self.assertEqual(report["exceptions"][0]["reason"],"wrong-card-geography")
        self.assertFalse((self.root/"candidate/generation").exists());self.assert_prior_untouched()
    def test_private_field_holds_even_when_provider_verified_write(self):
        self.capture(extra=True);self.global_receipt()
        report=self.stage()
        self.assertEqual(report["exceptions"][0]["reason"],"unexpected-public-card-fields")
        self.assertFalse((self.root/"candidate/generation").exists())
    def test_small_or_incomplete_directory_never_fills_missing_rows(self):
        self.capture(count=14);self.global_receipt()
        report=self.stage()
        self.assertEqual(report["exceptions"][0]["reason"],"insufficient-real-listings");self.assert_prior_untouched()
    def test_missing_terminal_index_holds_otherwise_good_town(self):
        self.capture()
        report=self.stage()
        self.assertEqual(report["status"],"held");self.assertEqual(report["release_gate"],"missing-or-unsafe-receipt")
        self.assertFalse((self.root/"candidate/generation").exists())
    def test_global_index_cannot_erase_unchanged_town(self):
        self.capture();self.global_receipt()
        gm,files=read_sealed(self.receipts/"receipt-2","receipt")
        root=json.loads(files["site-index/manifest.json"]);root["states"]["IA"]=1
        shard=json.loads(files["site-index-state-ia/manifest.json"]);shard["towns"]=[[self.new["slug"][:-3],self.new["name"]]]
        files["site-index/manifest.json"]=encode(root);files["site-index-state-ia/manifest.json"]=encode(shard)
        seal(self.receipts/"receipt-3",files,3)
        report=self.stage(self.batch(global_receipt="receipt-3"))
        self.assertIn(report["release_gate"],("prior-site-index-entry-removed","prior-site-index-state-count-decreased"));self.assert_prior_untouched()
    def test_tampered_receipt_bytes_not_released(self):
        self.capture();self.global_receipt()
        f=self.receipts/"receipt-1/public/v1"/self.new["slug"]/"manifest.json";f.write_bytes(f.read_bytes()+b" ")
        report=self.stage();self.assertEqual(report["exceptions"][0]["reason"],"invalid-or-incomplete-receipt")
        self.assert_prior_untouched()
    def test_capacity_held_is_not_attempted_and_daily_cap_rejects(self):
        held=[dict(geoid=self.new["geoid"],outcome="capacity-held",reason="capacity-held")]
        report=self.stage(self.batch(held,before=120));self.assertEqual(report["attempted_this_batch"],0)
        with self.assertRaisesRegex(ReviewHold,"daily-attempt-limit"):
            prepare_candidate(self.prior,self.receipts,self.registry,self.batch(before=120),self.root/"new")
    def test_delta_budget_and_missing_global_are_holds_not_publication(self):
        self.capture();self.global_receipt()
        with patch("incremental_rollout_candidate.MAX_DELTA_BYTES",1):
            report=self.stage()
        self.assertEqual(report["exceptions"][0]["reason"],"delta-budget-exceeded")
        self.assertFalse((self.root/"candidate/generation").exists())
        self.assert_prior_untouched()
    def test_guarded_planner_selection_and_duplicate_geoid(self):
        attempt=dict(geoid=self.new["geoid"],outcome="failed",reason="source-unavailable")
        planner={"covered_all_states":False,"preferred":[self.other["geoid"]],"unseen":[self.other["geoid"]],"due":[]}
        with self.assertRaisesRegex(ReviewHold,"planner-selection-mismatch"):self.stage(self.batch([attempt],planner=planner))
        with self.assertRaisesRegex(ReviewHold,"unknown-duplicate-geoid"):self.stage(self.batch([attempt,attempt]))
    def test_stale_refresh_and_conflict_do_not_replace_prior_generation(self):
        snap=snapshot(self.old,"2026-12-29T00:00:00Z");# simulate separate retained, sealed old publisher receipt
        storage=VerifiedFixtureStorage()
        with patch("indexnow.configured_key",return_value=None):
            capture_publish(publish,snap,storage,self.receipts/"receipt-1",1)
        attempts=[dict(geoid=self.old["geoid"],market=self.old,outcome="captured",receipt="receipt-1")]
        report=self.stage(self.batch(attempts));self.assertEqual(report["exceptions"][0]["reason"],"stale-or-conflicting-snapshot")
        self.assert_prior_untouched()
    def test_deferred_public_seo_write_has_no_sealed_receipt(self):
        self.storage.fail="v1/town-seo-preview-"+self.new["slug"]+"/manifest.json"
        capture=self.capture()
        self.assertTrue(capture["held"])
        self.assertFalse((self.receipts/"receipt-1").exists())
        report=self.stage();self.assertEqual(report["exceptions"][0]["reason"],"missing-or-unsafe-receipt")

if __name__=="__main__":unittest.main()

