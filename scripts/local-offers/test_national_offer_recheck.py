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

 def test_shared_first_party_source_fetched_once_with_separate_exact_facts(self):
  def row(ident,terms,expiry=None):
   return {'id':ident,'url':'https://news.dunkindonuts.com/official-offer','title':ident,'terms':'verified campaign '+ident,'expires':expiry,'evidenceTerms':terms}
  rows=[row('meal',['meal deal','$6','hash browns']),row('munchkins',['free 3ct','jan. 8','1/14/2027'],'2027-01-15T05:00:00Z'),row('other',['unadvertised','$1','free'])]
  calls=[]
  def get(url):
   calls.append(url);return 'meal deal $6 hash browns; free 3ct Munchkins Jan. 8 through 1/14/2027'
  result,held=recheck(rows,when('2027-01-09T12:00:00Z'),get=get)
  self.assertEqual(len(calls),1)
  self.assertEqual(set(result['offers']),{'meal','munchkins'})
  self.assertEqual([x['id'] for x in held],['other'])
  self.assertEqual(result['offers']['munchkins']['expires'],'2027-01-15T05:00:00Z')
  result,held=recheck(rows,when('2027-01-15T05:00:00Z'),get=get,previous=result)
  self.assertNotIn('munchkins',result['offers'])
