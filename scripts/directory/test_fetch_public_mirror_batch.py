import tempfile,unittest
from pathlib import Path
from fetch_public_mirror_batch import capture
from bootstrap_public_mirror import make_plan
from incremental_public_mirror import digest,encode
from test_bootstrap_public_mirror import metadata,stamps,NOW
from test_incremental_public_mirror import town
class PublicFetchTests(unittest.TestCase):
 def test_manifest_first_once_no_old_reads_and_approval(self):
  data=town('ottumwa-ia','a'*24,NOW);old='ottumwa-ia/'+'b'*24+'/retail/1.json'
  all_data={**data,old:b'[]'};plan=make_plan(metadata(all_data),NOW);seen=[]
  def get(k,size):seen.append(k);return all_data[k]
  with tempfile.TemporaryDirectory() as root:
   output=Path(root)/'capture'
   with self.assertRaisesRegex(ValueError,'approval'):capture(plan,0,stamps(all_data),output,'bad','',NOW,get)
   self.assertEqual(seen,[])
   result=capture(plan,0,stamps(all_data),output,digest(encode(plan)),'APPROVED_PUBLIC_GET_BATCH',NOW,get)
   self.assertEqual(set(seen),set(data));self.assertEqual(len(seen),len(data));self.assertEqual(result['calls'],4);self.assertTrue(result['unsealed'])
   self.assertFalse((output/'receipt.json').exists());self.assertTrue((output/'before.json').is_file())
 def test_bad_transport_holds_no_retry(self):
  data=town('ottumwa-ia','a'*24,NOW);plan=make_plan(metadata(data),NOW);seen=[]
  def get(k,size):seen.append(k);return b'bad'
  with tempfile.TemporaryDirectory() as root:
   out=Path(root)/'capture'
   with self.assertRaises(ValueError):capture(plan,0,stamps(data),out,digest(encode(plan)),'APPROVED_PUBLIC_GET_BATCH',NOW,get)
   self.assertEqual(len(seen),1);self.assertFalse(out.exists())
if __name__=='__main__':unittest.main()
