import datetime as dt, unittest
from chain_source_monitor import scan, UTC
class ChainSourceMonitorTest(unittest.TestCase):
 def test_single_source_multiple_towns_and_hold(self):
  towns={('IA','ottumwa'):'a',('FL','daytona-beach'):'b'}
  master=[{'brand':'mcdonalds','category':'restaurant','url':'https://www.mcdonalds.com/us/en-us/deals.html','facts':['free fries']}]
  places=[{'merchant':'McDonalds','website':'https://www.mcdonalds.com/','state':s,'city':c} for s,c in towns]
  calls=[]
  def get(url):calls.append(url);return '<p>Free fries</p>'
  out=scan(master,places,towns,dt.datetime.now(UTC),get,True)
  self.assertEqual(len(calls),1)
  self.assertEqual(len(out['chains'][0]['candidateTownLocations']),2)
  self.assertFalse(out['chains'][0]['approvedForPublication'])
  self.assertEqual(scan(master,places,towns,dt.datetime.now(UTC),lambda _: '<p>Different offer</p>',True)['chains'][0]['status'],'changed-or-hidden-hold')
 def test_noncorporate_domain_rejected(self):
  with self.assertRaises(ValueError):scan([{'brand':'subway','url':'https://example.com/'}],[],{},dt.datetime.now(UTC))
