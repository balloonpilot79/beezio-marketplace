import unittest,datetime as dt
from local_offer_scout import dated_local_adapter,when
from build_review_feed import build
class AttractionRefresh(unittest.TestCase):
 def test_only_exact_source_refreshes_review_cutoff(self):
  old={'id':'a','city':'Altoona','state':'IA','merchant':'Adventureland Resort','timezone':'America/Chicago','sourceUrl':'https://www.adventurelandpark.com/','title':'Season passes from $69.99','startsAt':'2026-12-30T20:35:00Z','endsAt':'2027-01-13T20:35:00Z','verifiedAt':'2026-12-30T20:35:00Z','expiryKind':'review','enabled':False}
  src={**old,'url':old['sourceUrl'],'adapter':'reviewed-attraction-v1','reviewCandidate':{k:v for k,v in old.items() if k!='enabled'},'evidenceTerms':['season passes','$69.99','2027']}
  now=when('2027-01-06T00:00:00Z')
  candidates,_=dated_local_adapter('2027 season passes $69.99',src,now)
  self.assertEqual(len(candidates),1)
  refreshed,report=build({'version':1,'offers':[old]},[],{('IA','altoona'):'x'},now,{'candidates':candidates})
  self.assertEqual(report['exactSourceRechecksRefreshed'],1)
  self.assertFalse(refreshed['offers'][0]['enabled'])
  self.assertEqual(when(refreshed['offers'][0]['endsAt']),now+dt.timedelta(days=14))
  self.assertEqual(dated_local_adapter('2027 season passes $89.99',src,now)[0],[])
 def test_chain_parser_requires_dates_discount_and_named_price(self):
  from chain_source_monitor import structured_chain_candidates
  import json
  now=when('2026-12-30T00:00:00Z')
  offer={'@type':'Offer','name':'Pizza deal','description':'Save $5 with qualifying order','price':'12.99','priceCurrency':'USD','validFrom':'2026-12-29T00:00:00Z','validThrough':'2027-01-05T00:00:00Z'}
  make=lambda row:'<script type="application/ld+json">'+json.dumps(row)+'</script>'
  valid=structured_chain_candidates(make(offer),'dominos','https://www.dominos.com/',now)
  self.assertEqual(len(valid),1);self.assertFalse(valid[0]['approvedForPublication'])
  self.assertEqual(structured_chain_candidates(make({**offer,'validThrough':'2026-12-29T00:00:00Z'}),'dominos','https://www.dominos.com/',now),[])
  self.assertEqual(structured_chain_candidates(make({**offer,'priceCurrency':'EUR'}),'dominos','https://www.dominos.com/',now),[])
