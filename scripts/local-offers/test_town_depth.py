import unittest
import json, pathlib
from local_offer_scout import when
from town_coverage import audit
from discover_coupon_sources import bounded_priority,plan
from chain_source_monitor import scan

class TownDepthTest(unittest.TestCase):
    now=when('2026-12-30T00:00:00Z')
    town={('IA','ottumwa'):'a',('IA','agency'):'b',('FL','daytona-beach'):'c'}
    def row(self,i,**changes):
        return dict(id='campaign-'+str(i),city='Ottumwa',state='IA',merchant='Subway',title='Save $'+str(i),priceLabel='$'+str(i)+' off',category='restaurant',sourceUrl='https://www.subway.com/deals',startsAt='2026-12-28T00:00:00Z',endsAt='2027-01-20T00:00:00Z',verifiedAt='2026-12-28T00:00:00Z',**{}) | changes
    def report(self,rows,**kwargs):
        return audit({'offers':rows},self.town,self.now,{'sources':[]},True,**kwargs)
    def test_true_six_and_duplicate_branches_not_counted(self):
        rows=[self.row(i) for i in range(1,7)]
        out=self.report(rows+[self.row(1,id='duplicate-branch',sourceUrl='https://www.subway.com/another-location'),self.row(7,id='campaign-1')])
        self.assertEqual(out['meetingLocalTarget'],1)
        self.assertEqual(out['belowLocalTarget'],2)
        self.assertEqual(out['withoutDatedLocalOffers'],2)
        self.assertEqual(out['totalLocalShortfall'],12)
        ott=next(r for r in out['towns'] if r['slug']=='ottumwa')
        self.assertEqual(ott['datedLocalOffers'],6)
        self.assertFalse(ott['needsLocalOffers'])
        self.assertEqual(ott['earliestLocalExpiry'],'2027-01-11T00:00:00+00:00')
    def test_five_misses_and_stale_expired_unknown_not_counted(self):
        out=self.report([self.row(i) for i in range(1,6)]+[self.row(6,verifiedAt='2026-12-10T00:00:00Z'),self.row(7,endsAt='2026-12-29T00:00:00Z'),self.row(8,state=''),self.row(9,sourceUrl='http://example.com'),self.row(10,enabled=False)])
        ott=next(r for r in out['towns'] if r['slug']=='ottumwa')
        self.assertEqual(ott['localOfferShortfall'],1)
        self.assertEqual(out['withoutDatedLocalOffers'],2)
        self.assertTrue(ott['needsLocalOffers'])
    def test_travel_separate_from_local_and_explicit_scope(self):
        row=self.row(1,merchant='Blank Park Zoo',category='attraction',regionalTownKeys=['ia/agency','fl/daytona-beach'],regionalStates=['IA'],nationalTravel=True,travelOnly=True)
        result=self.report([row]);by={r['slug']:r for r in result['towns']}
        self.assertEqual(by['agency']['regionalAttractions'],1)
        self.assertEqual(by['daytona-beach']['regionalAttractions'],0)
        self.assertEqual(by['daytona-beach']['nationalTravelCampaigns'],1)
        self.assertEqual(result['withoutDatedLocalOffers'],3)
    def test_permanent_free_access_is_not_a_promotional_slot_but_conditional_free_is(self):
        free=self.row(20,merchant='Blank Park Zoo',category='attraction',title='Free access to grounds',priceLabel='Free admission',expiryKind='review',permanentFreeAccess=True,nationalTravel=True)
        conditional=self.row(21,merchant='Blank Park Zoo',category='attraction',title='Free museum admission on first Friday',priceLabel='Free admission',expiryKind='review')
        duplicate={**free,'id':'duplicate-free-access'}
        mislabeled_duplicate={k:v for k,v in {**free,'id':'old-duplicate'}.items() if k!='permanentFreeAccess'}
        result=self.report([self.row(i) for i in range(1,6)]+[mislabeled_duplicate,free,duplicate,conditional])
        ott=next(row for row in result['towns'] if row['slug']=='ottumwa')
        self.assertEqual(ott['datedLocalOffers'],6)
        self.assertEqual(ott['permanentFreeLocalAttractions'],1)
        self.assertEqual(ott['nationalTravelCampaigns'],0)
        self.assertEqual(result['totalPermanentFreeLocalAttractions'],1)
        self.assertFalse(ott['needsLocalOffers'])
    def test_actual_florida_feed_has_exactly_six_effective_campaigns_and_separate_free_access(self):
        root=pathlib.Path(__file__).resolve().parents[2]
        feed=json.loads((root/'project/project/public/data/local-specials.json').read_text())
        registry=json.loads((root/'scripts/local-offers/sources.json').read_text())
        wanted={'fernandina-beach':1,'mount-dora':0,'new-smyrna-beach':2}
        towns={('FL',town):'https://beezio.co/directory/fl/'+town for town in wanted}
        result=audit(feed,towns,when('2026-12-31T21:00:00Z'),registry,True)
        for row in result['towns']:
            self.assertEqual(row['datedLocalOffers'],6,row['slug'])
            self.assertEqual(row['permanentFreeLocalAttractions'],wanted[row['slug']])
            self.assertEqual(row['localOfferShortfall'],0)
        self.assertEqual(result['meetingLocalTarget'],3)
        self.assertEqual(result['totalPermanentFreeLocalAttractions'],3)
        # Classifications must survive exact weekly source rechecks.
        marks={r['id'] for r in feed['offers'] if r.get('permanentFreeAccess') is True}
        self.assertEqual(marks,{s['reviewCandidate']['id'] for s in registry['sources'] if s.get('reviewCandidate',{}).get('permanentFreeAccess') is True})
    def test_managed_switch_removes_legacy(self):
        row=self.row(1)
        matrix={'version':1,'campaigns':[{'id':'one','enabled':False,'locations':[{'id':row['id']}]}]}
        self.assertEqual(self.report([row],matrix=matrix)['withDatedLocalOffers'],0)
    def test_priority_and_no_starvation_when_stride_multiple(self):
        jobs=list(range(40)); seen=set()
        for i in range(10):
            selected=bounded_priority(jobs,lambda j:6 if j>=20 else 0,i*20,20)
            self.assertEqual(len(selected),len(set(selected)))
            self.assertEqual(len(selected),20)
            self.assertGreaterEqual(sum(x>=20 for x in selected),15)
            seen.update(selected)
        self.assertEqual(seen,set(jobs))
    def test_partial_gaps_enter_discovery_and_chain_prioritizes(self):
        cov={'towns':[{'state':'IA','slug':'ottumwa','needsLocalOffers':True,'localOfferShortfall':1},{'state':'IA','slug':'agency','needsLocalOffers':True,'localOfferShortfall':6}]}
        result=plan(self.town,cov,{'sources':[]},[],{},self.now)
        self.assertEqual(result['gapTownCount'],2)
        self.assertEqual(result['researchQueries'][0]['slug'],'agency')
        master=[{'brand':'subway','category':'food','url':'https://www.subway.com/deals'},{'brand':'mcdonalds','category':'food','url':'https://www.mcdonalds.com/deals'}]
        export=[{'merchant':'McDonalds','website':'https://www.mcdonalds.com','state':'IA','city':'Agency'}]
        out=scan(master,export,self.town,self.now,lambda _: '',True,offset=1,limit=1,coverage=cov)
        self.assertEqual(out['chains'][0]['brand'],'mcdonalds')
        self.assertFalse(out['chains'][0]['approvedForPublication'])
