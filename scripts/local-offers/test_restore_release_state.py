import unittest
from local_offer_scout import when
from restore_release_state import restore_feed
class RestoreRelease(unittest.TestCase):
 def test_respects_admin_switch_and_does_not_adopt_changed_prior_offer(self):
  row={'id':'a','title':'Free fries','verifiedAt':'2026-12-29T00:00:00Z','endsAt':'2027-01-10T00:00:00Z','enabled':False}
  now=when('2027-01-04T00:00:00Z')
  newer={**row,'verifiedAt':'2027-01-03T00:00:00Z','enabled':True,'regionalTownKeys':['ia/ankeny']}
  got=restore_feed({'offers':[row]},{'offers':[newer]},now)['offers'][0]
  self.assertEqual(got['verifiedAt'],newer['verifiedAt']);self.assertFalse(got['enabled'])
  changed=restore_feed({'offers':[row]},{'offers':[{**newer,'title':'Other offer'}]},now)['offers'][0]
  self.assertEqual(changed,row)
