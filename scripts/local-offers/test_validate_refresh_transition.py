import datetime as dt, unittest
from validate_refresh_transition import compare_local, compare_menu

NOW=dt.datetime(2026,12,31,12,tzinfo=dt.timezone.utc)
OLD='2026-12-20T12:00:00Z'
CHECKED='2026-12-31T11:00:00Z'
DATE='2027-01-03T12:00:00Z'
BASE_ROW={'id':'a','city':'Ottumwa','state':'IA','merchant':'Subway','title':'Test','startsAt':OLD,'endsAt':DATE,'verifiedAt':OLD,'enabled':False,'sourceUrl':'https://www.subway.com/'}
TOWNS={('IA','ottumwa'):'https://beezio.co/local/ia/ottumwa'}

class TransitionTests(unittest.TestCase):
    def test_held_rows_and_disabled_switch_cannot_change(self):
        old={'version':1,'offers':[BASE_ROW]}
        self.assertEqual(compare_local(old,old,{},[],TOWNS,{},NOW),(0,0))
        with self.assertRaises(ValueError):
            compare_local(old,{'version':1,'offers':[{**BASE_ROW,'enabled':True}]},{},[],TOWNS,{},NOW)
        with self.assertRaises(ValueError):
            compare_local(old,{'version':1,'offers':[{**BASE_ROW,'verifiedAt':CHECKED}]},{},[],TOWNS,{},NOW)
        new={**BASE_ROW,'verifiedAt':CHECKED}
        self.assertEqual(compare_local(old,{'version':1,'offers':[new]},{'candidates':[new]},[],TOWNS,{},NOW),(1,0))
    def test_exact_menu_source_and_held_branch(self):
        row={'state':'IA','slug':'ottumwa','city':'Ottumwa','address':'1 Main St','url':'https://restaurants.subway.com/united-states/ia/ottumwa/1-main-st','sourceUrl':'https://restaurants.subway.com/united-states/ia/ottumwa/1-main-st','checkedAt':OLD,'reviewBy':DATE,'enabled':False}
        old={'campaigns':[{'id':'subway-menu-of-day','merchant':'Subway','enabled':True,'locations':[row]}]}
        compare_menu(old,old,old,{},TOWNS,NOW)
        changed={'campaigns':[{**old['campaigns'][0],'locations':[{**row,'enabled':True}]}]}
        with self.assertRaises(ValueError):
            compare_menu(old,changed,changed,{},TOWNS,NOW)

if __name__=='__main__':
    unittest.main()
