import datetime as dt,hashlib,json,pathlib,tempfile,unittest
from mirror_chain_presence import read_town
from local_offer_scout import UTC
class MirrorPresence(unittest.TestCase):
 def test_exact_and_hash(self):
  with tempfile.TemporaryDirectory() as folder:
   root=pathlib.Path(folder); scope=root/'test-city-ca';scope.mkdir();version='a'*24
   m={'schema_version':1,'market':{'slug':'test-city-ca','state':'CA'},'version':version,'fetched_at':'2026-12-30T12:00:00Z','categories':{'restaurants':{'pages':[f'{version}/restaurants/1.json']}}}
   def row(name,id,city,state):return {'name':name,'id':id,'address':{'city':city,'region':state,'line1':'1 Main St'}}
   payload={'test-city-ca/manifest.json':json.dumps(m),f'test-city-ca/{version}/restaurants/1.json':json.dumps([row("McDonald's",'node-1','Test City','CA'),row('Taco Bell','node-2','Other City','CA'),row('Subway','node-3','Test City','NV'),row('KFC','fake','Test City','CA')])}
   raw=json.dumps(payload).encode();h=hashlib.sha256(raw).hexdigest();fp=scope/(h+'.json');fp.write_bytes(raw)
   (scope/'index.json').write_text(json.dumps({'schema':1,'objects':{k:h for k in payload}}))
   result=read_town(root,'CA','test-city',dt.datetime.now(UTC));self.assertEqual(result['brands'],['mcdonalds']);self.assertEqual(result['locations']['mcdonalds'][0]['address'],'1 Main St')
   fp.write_bytes(raw+b' ');self.assertRaises(ValueError,read_town,root,'CA','test-city',dt.datetime.now(UTC))
