import datetime as dt, json, pathlib, unittest
from local_offer_scout import dated_local_adapter, when
from build_review_feed import build

class FloridaValue(unittest.TestCase):
 def test_reviewed_source_terms_refresh_only_existing_and_exact_location(self):
  root=pathlib.Path(__file__).resolve().parents[2]
  registry=json.loads((root/'scripts/local-offers/sources.json').read_text())['sources']
  ids={'fernandina-beach-tastys-tuesday-kids','fernandina-beach-amelia-museum-free-fridays','mount-dora-froggers-sunday-pizza','new-smyrna-beach-marine-discovery-eco-tour','new-smyrna-beach-marine-discovery-free-grounds'}
  sources=[s for s in registry if s.get('reviewCandidate',{}).get('id') in ids]
  self.assertEqual(len(sources),5)
  now=when('2027-01-07T20:15:00Z')
  for src in sources:
   with self.subTest(merchant=src['merchant'],url=src['url']):
    terms=src['evidenceTerms']
    old=src['reviewCandidate']
    candidates,held=dated_local_adapter(' '.join(terms),src,now)
    self.assertEqual(len(candidates),1)
    self.assertEqual(held,[])
    self.assertEqual(dated_local_adapter(' '.join(terms[:-1]),src,now)[0],[])
    self.assertEqual(dated_local_adapter(' '.join(terms),{**src,'city':'Miami'},now)[0],[])
    refreshed,report=build({'version':1,'offers':[old]},[],{('FL',old['city'].lower().replace(' ','-')):'x'},now,{'candidates':candidates})
    self.assertEqual(report['exactSourceRechecksRefreshed'],1)
    self.assertEqual(when(refreshed['offers'][0]['endsAt']),now+dt.timedelta(days=14))
    noauto,_=build({'version':1,'offers':[]},[],{('FL',old['city'].lower().replace(' ','-')):'x'},now,{'candidates':candidates})
    self.assertEqual(noauto['offers'],[])
