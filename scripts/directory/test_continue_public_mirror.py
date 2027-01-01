import tempfile,unittest
from pathlib import Path
from continue_public_mirror import remaining_plan,stage_status,final_generation,validate_batch_metadata,reserve_attempt
from bootstrap_public_mirror import make_plan,seal_batch
from incremental_public_mirror import bootstrap,encode,read_sealed
from test_bootstrap_public_mirror import metadata,stamps,write,NOW
from test_incremental_public_mirror import town
class ContinuationTests(unittest.TestCase):
 def test_resume_excludes_retained_and_final_drift_holds(self):
  a=town('ottumwa-ia','a'*24,NOW);b=town('another-ia','b'*24,NOW)
  globalfiles={'site-index/manifest.json':encode({'schema':1,'states':{'IA':2}}),'site-index-state-ia/manifest.json':encode({'schema':1,'state':'IA','towns':[['another','Another'],['ottumwa','Ottumwa']]})}
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);source=root/'base/public/v1';write(source,{**a,**globalfiles});baseline=root/'baseline';bootstrap(source,baseline)
   full=make_plan(metadata({**a,**b,**globalfiles}),NOW);plan=remaining_plan(full,baseline)
   self.assertEqual(plan['towns'],1);self.assertEqual(plan['objects_upper'],4)
   self.assertEqual(validate_batch_metadata(plan,0,stamps(b))['objects'],4)
   with self.assertRaisesRegex(ValueError,'drift'):validate_batch_metadata(plan,0,stamps(b)[:-1])
   _,status=stage_status(plan,baseline,[],NOW);self.assertEqual(status['next_batch'],0)
   attempts=root/'attempts';attempts.mkdir();r=reserve_attempt(plan,baseline,[],NOW,attempts);self.assertEqual(len(r['attempt_sha256']),64)
   with self.assertRaisesRegex(ValueError,'already reserved'):reserve_attempt(plan,baseline,[],NOW,attempts)
   source2=root/'next/public/v1';write(source2,b);receipt=root/'receipt'
   seal_batch(plan,0,source2,receipt,NOW,stamps(b),stamps(b))
   _,status=stage_status(plan,baseline,[receipt],NOW);self.assertIsNone(status['next_batch'])
   self.assertEqual(status['captured_calls'],4)
   with self.assertRaisesRegex(ValueError,'duplicate'):stage_status(plan,baseline,[receipt,receipt],NOW)
   before=stamps({**a,**b,**globalfiles});after=[dict(x) for x in before];after[0]['etag']='drift'
   with self.assertRaisesRegex(ValueError,'Source drift'):final_generation(plan,baseline,[receipt],NOW,root/'held',before,after)
   self.assertFalse((root/'held').exists())
   report=final_generation(plan,baseline,[receipt],NOW,root/'complete',before,before)
   self.assertEqual(report['towns'],2);self.assertEqual(read_sealed(root/'complete','inventory')[1],{**a,**b,**globalfiles})
if __name__=='__main__':unittest.main()
