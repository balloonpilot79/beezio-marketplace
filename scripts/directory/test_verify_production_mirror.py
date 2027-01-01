import json,tempfile,unittest
from pathlib import Path
from pack_public_mirror import pack,encode
from test_incremental_public_mirror import town
from verify_production_mirror import verify
class ProductionMirrorTests(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name);self.source=self.root/'public/v1';self.source.mkdir(parents=True)
  self.towns={**town('ottumwa-ia','a'*24,'2026-12-31T00:00:00Z'),**town('carroll-ia','b'*24,'2026-12-31T00:00:00Z')}
  globals={
   'site-index/manifest.json':{'schema':1,'states':{'IA':2}},
   'site-index-state-ia/manifest.json':{'schema':1,'state':'IA','towns':[['ottumwa','Ottumwa'],['carroll','Carroll']]},
   'town-seo-sitemap/manifest.json':{'schema':1,'processed':{'ottumwa-ia':1,'carroll-ia':0}},
   'business-seo-sitemap/manifest.json':{'schema':2,'states':{'IA':1}},
   'business-seo-sitemap-ia/manifest.json':{'schema':2,'towns':{'ottumwa-ia':'a'*24}},
  }
  for key,raw in {**self.towns,**{k:encode(v) for k,v in globals.items()}}.items():
   p=self.source/key;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(raw)
  self.mirror=self.root/'mirror';pack(self.source,self.mirror)
 def tearDown(self):self.temp.cleanup()
 def test_exact_verified_input_and_truthful_sitemap(self):
  r=verify(self.mirror,2);self.assertEqual(r['townScopes'],2);self.assertEqual(r['siteIndexTowns'],2);self.assertEqual(r['publicListingCount'],2);self.assertEqual(r['townSeoReady'],1);self.assertEqual(r['townSeoNotReady'],1);self.assertEqual(r['businessSeoTowns'],1)
  self.assertEqual(verify(self.mirror,2,r['mirrorSha256']),r)
  with self.assertRaisesRegex(ValueError,'digest mismatch'):verify(self.mirror,2,'a'*64)
  with self.assertRaisesRegex(ValueError,'Incomplete'):verify(self.mirror,3)
 def test_tamper_missing_page_or_extra_file_held(self):
  shard=next(p for p in (self.mirror/'ottumwa-ia').iterdir() if p.name!='index.json')
  raw=shard.read_bytes();shard.write_bytes(raw+b' ')
  with self.assertRaisesRegex(ValueError,'SHA mismatch'):verify(self.mirror,2)
  shard.write_bytes(raw);shard.unlink()
  with self.assertRaises((ValueError,KeyError)):verify(self.mirror,2)
  shard.write_bytes(raw);(self.mirror/'private.json').write_text('{}')
  with self.assertRaisesRegex(ValueError,'Unrecognized'):verify(self.mirror,2)
 def test_malformed_global_and_business_version_hold(self):
  (self.source/'business-seo-sitemap-ia/manifest.json').write_bytes(encode({'schema':2,'towns':{'ottumwa-ia':'c'*24}}))
  bad=self.root/'bad';pack(self.source,bad)
  with self.assertRaisesRegex(ValueError,'stale'):verify(bad,2)
  (self.source/'site-index-state-ia/manifest.json').write_bytes(encode({'schema':1,'state':'IA','towns':[['ottumwa','Ottumwa']]}))
  bad=self.root/'missing';pack(self.source,bad)
  with self.assertRaisesRegex(ValueError,'Incomplete site-index'):verify(bad,2)
if __name__=='__main__':unittest.main()
