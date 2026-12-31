import unittest,datetime as dt
from chain_location_menu_scout import scout,menu_evidence,ROOT
from local_offer_scout import UTC
NOW=dt.datetime(2026,12,30,tzinfo=UTC)
class TestChainMenu(unittest.TestCase):
 def test_exact_location_not_city_wide_assumption(self):
  pages={ROOT:'<a href="/index/ia/">Iowa</a>','https://locations.tacojohns.com/index/ia/':'<a href="/index/ia/ottumwa/">Ottumwa</a><a href="/index/ia/fairfield/">Fairfield</a>','https://locations.tacojohns.com/index/ia/ottumwa/':'<a href="/ia/ottumwa/423-church-st/">Store</a>', 'https://locations.tacojohns.com/ia/ottumwa/423-church-st/':"Taco John's Menu Ottumwa $3 Deal $5 Deal"}
  r=scout({('IA','ottumwa'):'x'},NOW,get=lambda url:pages[url],pause=0)
  self.assertEqual(len(r['candidates']),2);self.assertTrue(all(x['merchantExpiry'] is None for x in r['candidates']))
  self.assertEqual(r['pagesRead'],4)
 def test_mismatched_store_and_expiration(self):
  self.assertEqual(menu_evidence("Taco John's Menu Orlando $5 Deal",'IA','ottumwa','x',NOW),[])
 def test_budget(self):
  r=scout({('IA','ottumwa'):'x'},NOW,get=lambda url:'<a href="/index/ia/">IA</a>',max_pages=1,pause=0)
  self.assertEqual(r['pagesRead'],1);self.assertEqual(r['candidates'],[])
