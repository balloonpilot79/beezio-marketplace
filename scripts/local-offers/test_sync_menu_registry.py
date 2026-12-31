import unittest,datetime as dt
from local_offer_scout import UTC
from sync_menu_registry import sync
NOW=dt.datetime(2026,12,30,19,tzinfo=UTC)
class SyncTests(unittest.TestCase):
    def setUp(self):
        self.registry={'campaigns':[{'id':'subway-menu-of-day','enabled':False,'locations':[{'state':'IA','slug':'ottumwa','city':'Ottumwa','sourceUrl':'https://restaurants.subway.com/united-states/ia/ottumwa/123-main-st','address':'123 Main St','checkedAt':'2026-12-29T00:00:00Z','enabled':False}]}]}
        self.row={'state':'IA','townSlug':'ottumwa','merchant':'Subway','title':'$6.99 Meal of the Day menu category','sourceUrl':'https://restaurants.subway.com/united-states/ia/ottumwa/123-main-st','addressEvidence':'123 Main St','checkedAt':NOW.isoformat(),'reviewBy':(NOW+dt.timedelta(days=7)).isoformat(),'merchantExpiry':None}
    def test_preserve_global_and_local_off_switches_and_add_new_town(self):
        n={**self.row,'townSlug':'ankeny','sourceUrl':'https://restaurants.subway.com/united-states/ia/ankeny/123-main-st'}
        result,count=sync(self.registry,{'candidates':[self.row,n]}, {('IA','ottumwa'),('IA','ankeny')},NOW)
        c=result['campaigns'][0]
        self.assertEqual(count,2);self.assertFalse(c['enabled']);self.assertFalse(c['locations'][0]['enabled']);self.assertTrue(c['locations'][1]['enabled'])
    def test_reject_forged_host_and_wrong_town(self):
        rows=[{**self.row,'sourceUrl':'https://subway.com.evil.test/a'},{**self.row,'sourceUrl':'https://restaurants.subway.com/united-states/fl/ottumwa/123-main-st'}]
        self.assertEqual(sync(self.registry,{'candidates':rows},{('IA','ottumwa')},NOW)[1],0)
