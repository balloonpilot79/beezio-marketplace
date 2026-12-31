import unittest
from local_offer_scout import when
from refresh_existing_menu import refresh
class ExistingMenuRecheck(unittest.TestCase):
 def test_matching_subway_branch_refreshed_without_hand_entry(self):
  row={'state':'IA','slug':'ottumwa','city':'Ottumwa','sourceUrl':'https://restaurants.subway.com/united-states/ia/ottumwa/123-main-st','url':'https://restaurants.subway.com/united-states/ia/ottumwa/123-main-st','address':'123 Main St','checkedAt':'2026-12-29T00:00:00Z','reviewBy':'2027-01-06T00:00:00Z','enabled':True}
  base={'campaigns':[{'id':'subway-menu-of-day','enabled':True,'locations':[row]}]}
  now=when('2027-01-04T00:00:00Z')
  valid='Your local Ottumwa Subway® Restaurant at 123 Main St brings bold new flavors. $6.99 Meal of the Day'
  r,count,held=refresh(base,{('IA','ottumwa'):'x'},now,get=lambda _:valid)
  self.assertEqual(count,1);self.assertEqual(held,0)
  self.assertEqual(r['campaigns'][0]['locations'][0]['checkedAt'],now.isoformat())
  changed,count,held=refresh(base,{('IA','ottumwa'):'x'},now,get=lambda _:valid.replace('$6.99','$8.99'))
  self.assertEqual(count,0);self.assertEqual(changed,base)
