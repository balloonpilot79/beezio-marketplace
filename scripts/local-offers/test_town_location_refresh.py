import datetime as dt
import json
import pathlib
import unittest
from local_offer_scout import dated_local_adapter, when
from build_review_feed import build
from corporate_policy import approved_merchant

class TownLocationRefresh(unittest.TestCase):
 def setUp(self):
  self.root=pathlib.Path(__file__).resolve().parents[2]
  self.registry=json.loads((self.root/'scripts/local-offers/sources.json').read_text())['sources']
  self.feed=json.loads((self.root/'project/project/public/data/local-specials.json').read_text())
  self.rows=[x for x in self.registry if x.get('adapter')=='reviewed-location-v1']
  self.now=when('2027-01-07T15:38:00Z')
 def test_reviewed_local_rows_refresh_only_on_exact_terms(self):
  self.assertEqual(len(self.rows),4)
  self.assertTrue(all(approved_merchant(row['merchant']) for row in self.rows))
  for src in self.rows:
   html=' '.join(src['evidenceTerms']).replace('&','&amp;')
   candidates,held=dated_local_adapter(html,src,self.now)
   self.assertEqual(len(candidates),1,(src['city'],held))
   self.assertEqual(when(candidates[0]['endsAt']),self.now+dt.timedelta(days=14))
   self.assertEqual(candidates[0]['city'],src['city'])
   self.assertEqual(dated_local_adapter(' '.join(src['evidenceTerms'][1:]).replace('&','&amp;'),src,self.now)[0],[])
   self.assertEqual(dated_local_adapter(html,{**src,'city':'another town'},self.now)[0],[])
 def test_held_grand_forks_not_auto_inserted_by_recheck(self):
  candidates=[]
  for src in self.rows:
   matches,_=dated_local_adapter(' '.join(src['evidenceTerms']).replace('&','&amp;'),src,self.now)
   candidates+=matches
  fresh,report=build(self.feed,[],{},self.now,{'candidates':candidates},True)
  self.assertEqual(report['exactSourceRechecksRefreshed'],3)
  self.assertFalse(any(x['id']=='grand-forks-pizza-ranch-kids-tuesday' for x in fresh['offers']))
  self.assertEqual(len(fresh['offers']),len(self.feed['offers']))
 def test_corporate_secondary_check_required_for_kids_buffet(self):
  children=[x for x in self.rows if x['reviewCandidate']['id'].endswith('kids-tuesday')]
  self.assertEqual(len(children),2)
  for src in children:
   self.assertEqual(src['dateEvidenceUrl'],'https://pizzaranch.com/deals-and-coupons/kids-eat-free')
   self.assertIn('each purchase of an adult buffet at regular price',src['dateEvidenceTerms'])

if __name__=='__main__':unittest.main()
