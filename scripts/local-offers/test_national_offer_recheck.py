import unittest
from local_offer_scout import when
from national_offer_recheck import recheck
class NationalRecheck(unittest.TestCase):
 def test_only_exact_terms_refresh_and_earlier_merchant_expiry_controls(self):
  row={'id':'mcd-fries','url':'https://www.mcdonalds.com/us/en-us/deals.html','title':'Free medium fries','terms':'$1 purchase weekly','expires':'2027-03-31T23:59:59Z','evidenceTerms':['free medium fries','$1','weekly']}
  now=when('2027-01-07T00:00:00Z')
  result,held=recheck([row],now,get=lambda _: 'free medium fries with $1 purchase, weekly')
  self.assertEqual(result['offers']['mcd-fries']['title'],row['title'])
  self.assertEqual(held,[])
  failed,held=recheck([row],now,get=lambda _: 'free medium fries with $2 purchase, weekly')
  self.assertEqual(failed['offers'],{});self.assertEqual(len(held),1)
  expired,_=recheck([row],when('2027-04-01T00:00:00Z'),get=lambda _: 'free medium fries $1 weekly',previous=result)
  self.assertEqual(expired['offers'],{})
