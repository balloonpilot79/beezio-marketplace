import json,pathlib,tempfile,unittest
from unittest.mock import patch
from local_offer_scout import run,when
class SharedReviewedSource(unittest.TestCase):
 def test_multiple_distinct_exact_review_ids_share_one_fetch(self):
  url='https://example.com/specials'
  old={'id':'a','city':'Mount Dora','state':'FL','merchant':'Froggers Grill & Bar','timezone':'America/New_York','sourceUrl':url,'title':'10 dollar meal','startsAt':'2026-12-31T20:20:00Z','endsAt':'2027-01-14T20:20:00Z','verifiedAt':'2026-12-31T20:20:00Z','expiryKind':'review'}
  first={**old,'url':url,'adapter':'reviewed-tourism-v1','sourceType':'official-merchant','approvedForScout':True,'reviewCandidate':old,'evidenceTerms':['pizza','sunday','10 dollars']}
  second={**first,'reviewCandidate':{**old,'id':'b','title':'Wednesday Burger'},'evidenceTerms':['burger','wednesday','10 dollars']}
  changed={**first,'reviewCandidate':{**old,'id':'c'},'evidenceTerms':['fish','friday','12 dollars']}
  generic={k:v for k,v in first.items() if k not in ('adapter','reviewCandidate')}
  with tempfile.TemporaryDirectory() as d:
   p=pathlib.Path(d);(p/'sitemap.xml').write_text('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://beezio.co/directory/fl/mount-dora</loc></url></urlset>')
   (p/'reg.json').write_text(json.dumps({'sources':[first,second,changed,second,generic]}))
   with patch('local_offer_scout.fetch',return_value='pizza sunday 10 dollars burger wednesday 10 dollars') as fetch:
    result=run(p/'sitemap.xml',p/'reg.json',p/'out.json',when('2027-01-07T20:20:00Z'),live=True,corporate_only=True)
    fetch.assert_called_once_with(url)
   self.assertEqual({x['id'] for x in result['candidates']},{'a','b'})
   self.assertIn('reviewed source facts changed',result['sources'][2]['reason'])
   self.assertEqual(result['sources'][3]['reason'],'duplicate reviewed offer')
   self.assertEqual(result['sources'][4]['reason'],'duplicate source')
   with patch('local_offer_scout.fetch',side_effect=TimeoutError('test')) as fetch:
    result=run(p/'sitemap.xml',p/'reg.json',p/'out.json',when('2027-01-07T20:20:00Z'),live=True,corporate_only=True)
    fetch.assert_called_once_with(url)
    self.assertEqual(result['candidates'],[])
