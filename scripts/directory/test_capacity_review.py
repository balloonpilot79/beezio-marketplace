import hashlib
import unittest
from dataclasses import replace
from capacity_review import *

class MemoryProvider:
    """No network: an immutable write error leaves the old public pointer."""
    def __init__(self,fail=None):
        self.objects={};self.calls=[];self.fail=fail
    def write_verified(self,obj):
        self.calls.append(obj.path)
        if obj.path==self.fail:raise OSError("mock failed upload")
        key=obj.bucket,obj.path
        if key in self.objects and not obj.manifest and self.objects[key]!=obj.body:raise ValueError("immutable conflict")
        self.objects[key]=obj.body

class CapacityReviewTest(unittest.TestCase):
    now=10000
    usage=AccountUsage("review-1",9900,100,50000,300_000_000,100_000_000,200_000_000,True,True)
    def plan(self,geoid="1900001",body=b'{"data":"fixture"}'):
        root=f"v1/town-{geoid}-ia"
        return TownWritePlan(geoid,(ObjectWrite("directory-source",f"osm/town-{geoid}/normalized.json",body),
            ObjectWrite("directory-public",f"{root}/version/restaurants/1.json",body),
            ObjectWrite("directory-public",f"{root}/manifest.json",body,True)),500,1000)
    def test_archive_roundtrip_with_original_provenance(self):
        original=encode({"source_extract":{"provider":"Geofabrik","source_url":"https://example.test/dated.osm.pbf"},"elements":[{"name":"same restaurant fixture","source":"OpenStreetMap"} for _ in range(1000)]})
        body=encode_archive(original)
        self.assertLess(len(body),len(original))
        self.assertEqual(decode_archive(body),original)
        self.assertEqual(decode_archive(original),original)
        self.assertEqual(encode_archive(original),body)
        envelope=json.loads(body);envelope["sha256"]="0"*64
        with self.assertRaises(ValueError):decode_archive(encode(envelope))
        envelope=json.loads(body);envelope["originalSize"]=1
        with self.assertRaises(ValueError):decode_archive(encode(envelope))
        self.assertEqual(encode_archive(b'{}'),b'{}')
    def test_budget_stale_unknown_or_over_cap_holds(self):
        ledger=Reserved("review-1")
        for usage in (replace(self.usage,measured_at=1),replace(self.usage,verified_free_plan=False),replace(self.usage,storage_bytes=STORAGE_LIMIT),replace(self.usage,cached_egress_bytes=EGRESS_LIMIT),replace(self.usage,uncached_egress_bytes=EGRESS_LIMIT)):
            with self.assertRaises(CapacityHold):reserve(usage,ledger,self.now,1,1)
        with self.assertRaises(CapacityHold):reserve(self.usage,Reserved("wrong"),self.now,1,1)
        self.assertEqual(reserve(self.usage,ledger,self.now,1,2),Reserved("review-1",1,2))
    def test_reserves_before_write_and_survives_failed_attempt(self):
        p=self.plan();provider=MemoryProvider(fail=p.writes[1].path)
        old=b'{"old":true}'
        provider.objects[(p.writes[-1].bucket,p.writes[-1].path)]=old
        checkpoint={}; persisted=[]
        out=review_batch(self.usage,Reserved("review-1"),self.now,[p],checkpoint,provider,
            lambda data:persisted.append(data),lambda cp:None)
        self.assertEqual(out["deferred"],[p.geoid])
        self.assertEqual(checkpoint[p.geoid]["next_attempt"],self.now+RETRY_AFTER)
        self.assertEqual(provider.objects[(p.writes[-1].bucket,p.writes[-1].path)],old)
        self.assertEqual(persisted[0],out["reservation"])
        provider.fail=None
        result=review_batch(self.usage,Reserved(**out["reservation"]),self.now+1,[p],checkpoint,provider,
            lambda data:persisted.append(data),lambda cp:None)
        self.assertEqual(result["completed"],[p.geoid])
        self.assertGreater(result["reservation"]["storage_bytes"],out["reservation"]["storage_bytes"])
        self.assertEqual(provider.objects[(p.writes[-1].bucket,p.writes[-1].path)],p.writes[-1].body)
    def test_budget_hold_before_network_and_no_checkpoint_skip(self):
        p=self.plan();provider=MemoryProvider();checkpoint={"1900002":{"next_attempt":42}}
        use=replace(self.usage,storage_bytes=STORAGE_LIMIT)
        result=review_batch(use,Reserved("review-1"),self.now,[p],checkpoint,provider,lambda data:None,lambda cp:None)
        self.assertEqual(result["held"],[p.geoid])
        self.assertEqual(provider.calls,[])
        self.assertNotIn(p.geoid,checkpoint)
        with self.assertRaises(OSError):review_batch(self.usage,Reserved("review-1"),self.now,[p],checkpoint,provider,lambda _: (_ for _ in ()).throw(OSError()),lambda cp:None)
        self.assertEqual(provider.calls,[])
    def test_no_duplicate_or_oversize_town_plan(self):
        p=self.plan();provider=MemoryProvider()
        with self.assertRaises(ValueError):review_batch(self.usage,Reserved("review-1"),self.now,[p,p],{},provider,lambda _:None,lambda _:None)
        for bad in (replace(p,writes=(p.writes[-1],)+p.writes[:-1]),replace(p,writes=(p.writes[0],p.writes[0],p.writes[-1])),replace(p,writes=(p.writes[0],replace(p.writes[1],body=b'x'*(MAX_PUBLIC_BYTES+1)),p.writes[-1]))):
            with self.assertRaises(CapacityHold):bad.costs()
        self.assertEqual(provider.calls,[])
    def test_prefer_state_local_and_keep_due_slot(self):
        first=["1900001","1200002","0500003","1200004","0600005"]
        first_state=[f"190000{i}" for i in range(1,7)]
        self.assertEqual(grouped_selection(first,first_state+first[1:],[first[-1]],False),first)
        selected=grouped_selection(first,first_state+first[1:-1],[first[-1]],True)
        self.assertEqual(selected,first_state[:4]+[first[-1]])
        self.assertEqual(len(selected),len(set(selected)))

    def test_snapshot_adapter_builds_only_complete_expected_pages(self):
        source=encode([{"source":"OpenStreetMap","name":"Example fixture"} for _ in range(100)])
        version=hashlib.sha256(source).hexdigest()[:24]
        market={"slug":"test-ia","geoid":"1900001","boundary_vintage":"2025"}
        path=version+"/restaurants/1.json"
        manifest={"version":version,"schema_version":1,"market":market,"listing_count":100,"categories":{"restaurants":{"pages":[path]}}}
        raw=encode({"source_extract":{"provider":"Geofabrik"},"elements":[]})
        plan=prepare_snapshot(market,{path:b'[]'},manifest,source,raw,other_write_bytes=500,other_read_bytes=1000)
        self.assertEqual(decode_archive(plan.writes[0].body),source)
        self.assertTrue(plan.writes[0].path.endswith("normalized.gzip.json"))
        self.assertEqual(decode_archive(plan.writes[1].body),raw)
        self.assertEqual(plan.writes[-1].body,encode(manifest))
        self.assertTrue(plan.writes[-1].manifest)
        for artifacts in ({},{path:b'[]',"extra.json":b'[]'}):
            with self.assertRaises(ValueError):prepare_snapshot(market,artifacts,manifest,source,raw,other_write_bytes=500,other_read_bytes=1000)
