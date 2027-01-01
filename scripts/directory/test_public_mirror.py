import json, tempfile, unittest
from pathlib import Path
from pack_public_mirror import pack

V='c21e046ede7261e90bb56e3a'
class TestMirror(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name);self.source=self.root/'public'/'v1';self.source.mkdir(parents=True)
 def tearDown(self):self.temp.cleanup()
 def put(self,path,obj):
  f=self.source/path;f.parent.mkdir(parents=True,exist_ok=True);f.write_text(json.dumps(obj),encoding='utf8')
 def market(self,slug):
  self.put(f'{slug}/manifest.json',{'schema_version':1,'market':{'slug':slug},'version':V,'categories':{'restaurants':{'pages':[f'{V}/restaurants/1.json']}}})
  self.put(f'{slug}/{V}/restaurants/1.json',[{'id':'node-1','name':'Fixture shop'}])
 def test_exact_bundle(self):
  self.market('ottumwa-ia');self.put('town-seo-preview-ottumwa-ia/manifest.json',{'schema':1,'slug':'ottumwa-ia','rows':[]})
  report=pack(self.source,self.root/'mirror');self.assertEqual(report['objects'],3);self.assertEqual(report['files'],3)
  index=json.loads((self.root/'mirror/ottumwa-ia/index.json').read_text());path=f'ottumwa-ia/{V}/restaurants/1.json';shard=index['objects'][path]
  obj=json.loads((self.root/f'mirror/ottumwa-ia/{shard}.json').read_text());self.assertEqual(obj[path],(self.source/path).read_text())
 def test_global_catalog_schema_contract(self):
  self.market('ottumwa-ia');self.put('business-seo-sitemap/manifest.json',{'schema':2,'towns':[]});self.put('business-seo-sitemap-ia/manifest.json',{'schema':2,'towns':[]});self.put('site-index/manifest.json',{'schema':1,'towns':[]})
  self.assertEqual(pack(self.source,self.root/'mirror')['scopes'],4)
  self.put('business-seo-sitemap-ia/manifest.json',{'schema':1,'towns':[]})
  with self.assertRaisesRegex(ValueError,'Invalid global'):pack(self.source,self.root/'bad-business')
  self.put('business-seo-sitemap-ia/manifest.json',{'schema':2,'towns':[]});self.put('site-index/manifest.json',{'schema':2,'towns':[]})
  with self.assertRaisesRegex(ValueError,'Invalid global'):pack(self.source,self.root/'bad-site')
 def test_incomplete_and_private_rejected(self):
  self.market('ottumwa-ia');(self.source/f'ottumwa-ia/{V}/restaurants/1.json').unlink()
  with self.assertRaisesRegex(ValueError,'Incomplete'):pack(self.source,self.root/'mirror')
  self.put('directory-source/manifest.json',{'secret':'not public'})
  with self.assertRaises(ValueError):pack(self.source,self.root/'mirror')
 def test_asset_budget_and_scale(self):
  for i in range(3122):self.market(f'town-{i}-ia')
  report=pack(self.source,self.root/'mirror');self.assertEqual(report['scopes'],3122);self.assertEqual(report['files'],6245);self.assertLess(report['files'],18500)
  with self.assertRaisesRegex(ValueError,'budget'):pack(self.source,self.root/'over',max_files=50)
 def test_compact_global_manifest_exact_and_bounded(self):
  import hashlib
  self.market('ottumwa-ia')
  self.put('site-index/manifest.json',{'schema':1,'states':{'IA':1}})
  self.put('business-seo-sitemap/manifest.json',{'schema':2,'states':{'IA':1}})
  self.put('town-seo-nearby-ia/manifest.json',{'schema':1,'state':'IA','towns':{}})
  report=pack(self.source,self.root/'mirror')
  self.assertEqual(report['files'],6)
  for scope in ['site-index','business-seo-sitemap','town-seo-nearby-ia']:
   path=scope+'/manifest.json';raw=(self.source/path).read_bytes()
   doc=json.loads((self.root/'mirror'/scope/'index.json').read_bytes())
   self.assertEqual(doc['schema'],2);self.assertEqual(set(doc['objects']),{path})
   self.assertEqual(doc['objects'][path]['body'].encode(),raw)
   self.assertEqual(doc['objects'][path]['sha256'],hashlib.sha256(raw).hexdigest())
   self.assertEqual(len(list((self.root/'mirror'/scope).iterdir())),1)
