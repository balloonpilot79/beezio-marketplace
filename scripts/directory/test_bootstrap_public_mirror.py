import tempfile, unittest, json
from pathlib import Path
from collections import defaultdict
from unittest.mock import patch
from bootstrap_public_mirror import (make_plan, required_roots, required_town_children,
 required_locator_children, seal_batch, complete, MAX_BATCH_CALLS, MAX_BATCH_BYTES)
from incremental_public_mirror import encode, read_sealed
from test_incremental_public_mirror import town
NOW='2027-01-01T01:00:00Z'
def metadata(files):
 groups=defaultdict(list)
 for k,v in files.items():groups[k.split('/')[0]].append(v)
 return [{'scope':s,'files':len(v),'bytes':sum(map(len,v)),'max_file':max(map(len,v)),'manifests':1} for s,v in groups.items()]
def stamps(files):
 return [{'name':'v1/'+k,'size':len(v),'etag':'fixture-'+str(len(v)),'updated_at':NOW} for k,v in files.items()]
def write(root,files):
 for k,v in files.items():
  p=root/k;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(v)
class BootstrapTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name)
  self.files={**town('ottumwa-ia','a'*24,NOW),**town('another-ia','b'*24,NOW),
      'site-index/manifest.json':encode({'schema':1,'states':{'IA':2}}),
      'site-index-state-ia/manifest.json':encode({'schema':1,'state':'IA','towns':[['another','Another'],['ottumwa','Ottumwa']]})}
  self.plan=make_plan(metadata(self.files),NOW)
  self.source=self.root/'export/public/v1';write(self.source,self.files)
 def tearDown(self):self.tmp.cleanup()
 def test_complete_current_exact_and_no_network(self):
  self.assertEqual(self.plan['towns'],2);self.assertEqual(len(self.plan['batches']),1)
  self.assertEqual(len(required_roots(self.plan,0)),6)
  self.assertEqual(required_town_children(self.files['ottumwa-ia/manifest.json'],'ottumwa-ia'),
       ['ottumwa-ia/'+'a'*24+'/business-index.json','ottumwa-ia/'+'a'*24+'/retail/1.json'])
  self.assertEqual(required_locator_children(self.files['ottumwa-ia/'+'a'*24+'/business-index.json'],'ottumwa-ia','a'*24),[])
  receipt=self.root/'receipt';seal_batch(self.plan,0,self.source,receipt,NOW,stamps(self.files),stamps(self.files))
  report=complete(self.plan,[receipt],self.root/'generation',NOW)
  self.assertEqual(report['towns'],2)
  _,final=read_sealed(self.root/'generation','inventory');self.assertEqual(final,self.files)
 def test_metadata_race_and_oversize_and_partial_hold(self):
  before=stamps(self.files);after=stamps(self.files);after[0]['etag']='changed'
  with self.assertRaisesRegex(ValueError,'updated during'):seal_batch(self.plan,0,self.source,self.root/'receipt',NOW,before,after)
  self.assertFalse((self.root/'receipt').exists())
  with self.assertRaisesRegex(ValueError,'Incomplete'):complete(self.plan,[],self.root/'generation',NOW)
  self.assertFalse((self.root/'generation').exists())
  with self.assertRaisesRegex(ValueError,'stale'):seal_batch(self.plan,0,self.source,self.root/'receipt','2027-01-03T00:00:00Z',before,before)
  old=self.source/'ottumwa-ia'/('b'*24)/'retail/1.json';old.parent.mkdir(parents=True);old.write_text('[]')
  with self.assertRaises(ValueError):seal_batch(self.plan,0,self.source,self.root/'receipt',NOW,before,before)
 def test_index_mismatch_never_promotes(self):
  self.files['site-index/manifest.json']=encode({'schema':1,'states':{'IA':1}})
  self.plan=make_plan(metadata(self.files),NOW);write(self.source,self.files)
  receipt=self.root/'receipt';seal_batch(self.plan,0,self.source,receipt,NOW,stamps(self.files),stamps(self.files))
  with self.assertRaisesRegex(ValueError,'index mismatch'):complete(self.plan,[receipt],self.root/'generation',NOW)
  self.assertFalse((self.root/'generation').exists())
 def test_3122_towns_bounded_without_splitting(self):
  rows=[]
  for i in range(3122):
   slug=f'fixture-{i}-ia'
   rows.extend([{'scope':slug,'files':12,'bytes':75000,'max_file':25000,'manifests':1},{'scope':'town-seo-preview-'+slug,'files':1,'bytes':1200,'max_file':1200,'manifests':1}])
  plan=make_plan(rows,NOW)
  self.assertEqual(plan['towns'],3122)
  self.assertLess(plan['mirror_asset_upper'],18500)
  self.assertTrue(all(b['calls_upper']<=MAX_BATCH_CALLS and b['bytes_upper']<=MAX_BATCH_BYTES for b in plan['batches']))
  self.assertEqual(sum(len(b['scopes']) for b in plan['batches']),3122)
if __name__=='__main__':unittest.main()
