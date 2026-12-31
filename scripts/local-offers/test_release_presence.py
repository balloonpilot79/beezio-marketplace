import unittest,datetime as dt
from coupon_chain_presence import build
from local_offer_scout import UTC
NOW=dt.datetime(2026,12,30,21,tzinfo=UTC)
class ReleasePresence(unittest.TestCase):
 def test_failed_snapshot_preserves_only_recent_verified_evidence(self):
  base={'towns':{'ia/ankeny':{'brands':['mcdonalds'],'observedAt':NOW.isoformat(),'sourceVersion':'a'*24},'ia/old':{'brands':['subway'],'observedAt':(NOW-dt.timedelta(days=14)).isoformat()}}}
  def fail(*args):raise ValueError('unavailable')
  result=build({('IA','ankeny'):'a',('IA','old'):'b'},fail,previous=base,now=NOW)
  self.assertEqual(list(result['towns']),['ia/ankeny'])
 def test_partial_current_manifest_reuses_full_same_version_only(self):
  key=('IA','ankeny');v='a'*24
  prior={'towns':{'ia/ankeny':{'brands':['mcdonalds'],'observedAt':NOW.isoformat(),'sourceVersion':v,'restaurantsComplete':True}}}
  def snapshot(path,*args):return {'schema_version':1,'version':v,'market':{'state':'IA','slug':'ankeny-ia'},'savings_brands':['caseys']}
  result=build({key:'x'},snapshot,manifest_only=True,previous=prior,now=NOW)
  self.assertEqual(result['towns']['ia/ankeny']['brands'],['caseys','mcdonalds'])
