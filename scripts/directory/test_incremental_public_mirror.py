import tempfile, json, unittest
from urllib.error import HTTPError
from io import BytesIO
from unittest.mock import patch
from pathlib import Path
from incremental_public_mirror import bootstrap,merge,capture_publish,CaptureStorage,encode,read_sealed

class FakeStorage:
 def __init__(self):self.calls=[];self.values={};self.fail=None
 def read(self,bucket,path,*,fresh=False):
  self.calls.append(('read',bucket,path))
  if (bucket,path) not in self.values:raise HTTPError('https://fixture.invalid',404,'missing',{},BytesIO())
  return self.values[(bucket,path)]
 def write(self,bucket,path,data,*,manifest=False):
  self.calls.append(('write',bucket,path))
  if path==self.fail:raise OSError('fixture write rejected')
  self.values[(bucket,path)]=data

def town(slug,version,when):
 row={'id':'node-1','name':'Fixture','address':{'city':'Fixture','region':'IA','line1':'1 Main'}}
 return {f'{slug}/manifest.json':encode({'schema_version':1,'market':{'slug':slug},'version':version,'fetched_at':when,'listing_count':1,'categories':{'retail':{'pages':[version+'/retail/1.json'],'count':1}}}),f'{slug}/{version}/retail/1.json':encode([row]),f'{slug}/{version}/business-index.json':encode({'schema':1,'slug':slug,'version':version,'listings':{'node-1':['retail',1,True]}}),f'town-seo-preview-{slug}/manifest.json':encode({'schema':1,'slug':slug,'rows':[['Fixture','retail','1 Main']]})}
def fake_publish(market,files,*,storage):
 storage.write('directory-source','private/raw.json',b'{"secret":"never copy"}')
 for key,value in files.items():storage.write('directory-public','v1/'+key,value,manifest=key.endswith('manifest.json'))
 # Existing publisher may read a global public root. The wrapper does not add reads.
 storage.read('directory-public','v1/site-index/manifest.json',fresh=True)

class MirrorIncrementalTests(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name);self.public=self.root/'input/public/v1';self.public.mkdir(parents=True)
  self.old=town('ottumwa-ia','a'*24,'2026-12-01T00:00:00Z');self.other=town('another-ia','b'*24,'2026-12-01T00:00:00Z')
  for p,data in {**self.old,**self.other}.items():f=self.public/p;f.parent.mkdir(parents=True,exist_ok=True);f.write_bytes(data)
  bootstrap(self.public,self.root/'generation-0')
  self.storage=FakeStorage();self.storage.values[('directory-public','v1/site-index/manifest.json')]=encode({'schema':1,'states':{'IA':2}})
 def tearDown(self):self.temp.cleanup()
 def test_capture_identical_transport_and_atomic_merge(self):
  new=town('ottumwa-ia','c'*24,'2026-12-02T00:00:00Z');baseline=FakeStorage();baseline.values.update(self.storage.values);fake_publish({'slug':'ottumwa-ia'},new,storage=baseline)
  result=capture_publish(fake_publish,({'slug':'ottumwa-ia'},new),self.storage,self.root/'receipt-1',1)
  self.assertEqual(result['objects'],5);self.assertEqual(baseline.calls,self.storage.calls)
  _,delta=read_sealed(self.root/'receipt-1','receipt');self.assertNotIn('private/raw.json',delta);self.assertTrue(all(b'secret' not in x for x in delta.values()))
  report=merge(self.root/'generation-0',[self.root/'receipt-1'],self.root/'generation-1');self.assertEqual(report['towns'],2)
  _,files=read_sealed(self.root/'generation-1','inventory');self.assertEqual(files['another-ia/manifest.json'],self.other['another-ia/manifest.json']);self.assertFalse(any('/'+'a'*24+'/' in k for k in files));self.assertEqual(files['ottumwa-ia/manifest.json'],new['ottumwa-ia/manifest.json'])
  _,prior=read_sealed(self.root/'generation-0','inventory');self.assertEqual(prior['ottumwa-ia/manifest.json'],self.old['ottumwa-ia/manifest.json'])
 def test_actual_publisher_real_write_sequence_is_unchanged(self):
  from ingest import publish,make_artifacts
  market={'id':'place-1960465','geoid':'1960465','slug':'ottumwa-ia','name':'Ottumwa','state':'IA','point':{'lat':41.0,'lon':-92.4}}
  version_rows=[{'id':'node-'+str(i+1),'name':'Fixture '+str(i+1),'address':{'city':'Ottumwa','region':'IA','line1':str(i)+' Main'},'website':None,'phone':None,'lat':41.0,'lon':-92.4,'source_url':'https://www.openstreetmap.org/node/'+str(i+1),'categories':['retail']} for i in range(20)]
  artifacts,manifest,source=make_artifacts(market,version_rows,'2026-12-03T00:00:00Z');snapshot=(market,artifacts,manifest,source,b'{"private":"never retain"}')
  baseline=FakeStorage();wrapped=FakeStorage()
  with patch('indexnow.configured_key',return_value=None):
   publish(*snapshot,storage=baseline)
   report=capture_publish(publish,snapshot,wrapped,self.root/'receipt-actual',1)
  self.assertFalse(report.get('held'));self.assertEqual(baseline.calls,wrapped.calls);self.assertEqual(baseline.values,wrapped.values)
  _,delta=read_sealed(self.root/'receipt-actual','receipt');self.assertTrue(all(b'never retain' not in data for data in delta.values()))
  combined=merge(self.root/'generation-0',[self.root/'receipt-actual'],self.root/'generation-actual');self.assertEqual(combined['towns'],2)
 def test_failed_or_deferred_write_never_creates_receipt(self):
  new=town('ottumwa-ia','c'*24,'2026-12-02T00:00:00Z');self.storage.fail='v1/town-seo-preview-ottumwa-ia/manifest.json'
  def deferred(market,files,*,storage):
   try:fake_publish(market,files,storage=storage)
   except OSError:pass
  result=capture_publish(deferred,({'slug':'ottumwa-ia'},new),self.storage,self.root/'receipt-1',1)
  self.assertTrue(result['held']);self.assertFalse((self.root/'receipt-1').exists())
  self.assertTrue((self.root/'generation-0/inventory.json').is_file())
 def test_stale_tamper_wrong_locator_and_no_overwrite(self):
  old=town('ottumwa-ia','d'*24,'2026-11-02T00:00:00Z');capture_publish(fake_publish,({'slug':'ottumwa-ia'},old),self.storage,self.root/'receipt-1',1)
  with self.assertRaisesRegex(ValueError,'Stale town'):merge(self.root/'generation-0',[self.root/'receipt-1'],self.root/'generation-1')
  self.assertFalse((self.root/'generation-1').exists())
  file=self.root/'receipt-1/public/v1/ottumwa-ia/manifest.json';file.write_bytes(file.read_bytes()+b' ')
  with self.assertRaisesRegex(ValueError,'hash mismatch'):merge(self.root/'generation-0',[self.root/'receipt-1'],self.root/'generation-1')
  bad=town('ottumwa-ia','e'*24,'2026-12-02T00:00:00Z');bad['ottumwa-ia/'+'e'*24+'/business-index.json']=encode({'schema':1,'slug':'ottumwa-ia','version':'e'*24,'listings':{'node-2':['retail',1,True]}})
  self.assertTrue(capture_publish(fake_publish,({'slug':'ottumwa-ia'},bad),self.storage,self.root/'receipt-2',2)['held'])
 def test_global_catalog_v2_and_duplicate_sequence(self):
  capture=CaptureStorage(self.storage);capture.write('directory-public','v1/business-seo-sitemap/manifest.json',encode({'schema':2,'states':{'IA':2}}),manifest=True);capture.receipt(self.root/'receipt-1',1)
  merge(self.root/'generation-0',[self.root/'receipt-1'],self.root/'generation-1')
  with self.assertRaisesRegex(ValueError,'sequence'):merge(self.root/'generation-1',[self.root/'receipt-1'],self.root/'generation-2')
  self.assertFalse((self.root/'generation-2').exists())
