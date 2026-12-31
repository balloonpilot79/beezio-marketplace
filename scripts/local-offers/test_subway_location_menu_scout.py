import unittest,datetime as dt
from subway_location_menu_scout import evidence,scout,ROOT
from local_offer_scout import UTC
NOW=dt.datetime(2026,12,30,tzinfo=UTC)
class TestSubway(unittest.TestCase):
 def test_exact_store_and_price(self):
  url=ROOT+'/ia/ottumwa/318-bar-dell-st';body='Your local Ottumwa Subway® Restaurant at 318 Bar Dell St brings bold new flavors. $6.99 Meal of the Day'
  self.assertIsNotNone(evidence(body,'IA','ottumwa',url,NOW))
  self.assertIsNone(evidence(body,'IA','carroll',url,NOW))
  self.assertIsNone(evidence(body.replace('$6.99','$8.99'),'IA','ottumwa',url,NOW))
 def test_bounded_tree_and_no_other_towns(self):
  state=ROOT+'/ia';city=state+'/ottumwa';store=city+'/318-bar-dell-st';pages={ROOT:'<a href="/united-states/ia">Iowa</a>',state:'<a href="/united-states/ia/ottumwa">Ottumwa</a><a href="/united-states/ia/pella">Pella</a>',city:'<a href="/united-states/ia/ottumwa/318-bar-dell-st">Store</a>',store:'Your local Ottumwa Subway® Restaurant at 318 Bar Dell St brings bold new flavors. $6.99 Meal of the Day'}
  r=scout({('IA','ottumwa'):'x'},NOW,get=lambda u:pages[u],limit=4,pause=0)
  self.assertEqual(r['attemptedPages'],4);self.assertEqual(len(r['candidates']),1);self.assertFalse(r['candidates'][0]['approvedForPublication'])
