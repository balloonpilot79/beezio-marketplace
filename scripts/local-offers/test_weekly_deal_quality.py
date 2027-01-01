"""Run the exact scheduled review entrypoint using only local first-party HTML fixtures."""
import datetime as dt,json,pathlib,subprocess,sys,tempfile,unittest
from urllib.error import HTTPError
from weekly_deal_quality import BoundedReader,chain_places,write,load
from local_offer_scout import when,UTC,towns_from_sitemap
from validate_refresh_transition import compare_local
from region_coverage import coordinates
HERE=pathlib.Path(__file__).parent
ROOT=HERE.parents[1]
NOW='2027-01-01T12:00:00Z'
MCD='https://www.mcdonalds.com/us/en-us/deals.html'
HOLD='https://www.pizzahut.com/deals'
ZOO='https://www.blankparkzoo.com/specials'
def offer(id,merchant,city,url,title,checked='2026-12-23T12:00:00Z',end='2027-01-06T12:00:00Z',review=True,**extra):
    return {'id':id,'city':city,'state':'IA','merchant':merchant,'title':title,'description':'Show qualifying terms at the selected merchant.','priceLabel':'$5 off','availabilityLabel':'Check terms','startsAt':'2026-12-01T00:00:00Z','endsAt':end,'verifiedAt':checked,'timezone':'America/Chicago','sourceUrl':url,'category':'restaurant',**({'expiryKind':'review'} if review else {}),**extra}
def source(row,terms,enabled=True):
    return {'city':row['city'],'state':row['state'],'merchant':row['merchant'],'timezone':row['timezone'],'url':row['sourceUrl'],'sourceType':'official-merchant','approvedForScout':enabled,'adapter':'reviewed-attraction-v1' if row['category']=='attraction' else 'reviewed-tourism-v1','evidenceTerms':terms,'reviewCandidate':row}
class WeeklyDealQuality(unittest.TestCase):
 def test_shared_cap_cache_and_deny(self):
    calls=[]
    def get(u):
        calls.append(u)
        if 'denied' in u:raise HTTPError(u,403,'Forbidden',None,None)
        return 'ok'
    r=BoundedReader(get,2,10)
    self.assertEqual(r(MCD),'ok');self.assertEqual(r(MCD),'ok')
    denied='https://denied.example/offer'
    for url in [denied,denied,'https://denied.example/another','https://other.example/']:
        with self.assertRaises(Exception):r(url)
    self.assertEqual(calls,[MCD,denied]);self.assertEqual(r.report()['uniqueAttempts'],2)
    self.assertEqual(r.report()['cachedReuses'],2);self.assertEqual(r.report()['budgetHeld'],1)
 def test_fixture_scheduled_entrypoint(self):
    with tempfile.TemporaryDirectory() as d:
        root=pathlib.Path(d);fixtures=root/'fixtures';fixtures.mkdir();out=root/'out'
        sitemap=root/'sitemap.xml';sitemap.write_text('<urlset>'+''.join('<url><loc>https://beezio.co/directory/ia/'+x+'</loc></url>' for x in ('ottumwa','ankeny','des-moines'))+'<url><loc>https://beezio.co/directory/nv/carson-city</loc></url></urlset>')
        a=offer('mcd-exact','McDonald’s','Ottumwa',MCD,'$5 off qualifying order')
        fixed=offer('mcd-fixed','McDonald’s','Ottumwa',MCD,'$3 off qualifying order',end='2027-01-03T12:00:00Z',review=False)
        changed=offer('mcd-changed','McDonald’s','Ottumwa',MCD,'$9 off qualifying order')
        failed=offer('pizza-hold','Pizza Hut','Ankeny',HOLD,'$5 off order')
        stale=offer('pizza-stale','Pizza Hut','Ankeny',HOLD,'$6 off order',checked='2026-12-15T12:00:00Z',end='2026-12-29T12:00:00Z')
        expired=offer('pizza-expired','Pizza Hut','Ankeny','https://www.pizzahut.com/expired','$7 off expired order',end='2026-12-31T12:00:00Z',review=False)
        disabled=offer('mcd-disabled','McDonald’s','Ottumwa',MCD,'Disabled coupon',enabled=False)
        recent=offer('mcd-recent','McDonald’s','Ottumwa',MCD,'Recent coupon',checked='2026-12-30T12:00:00Z',end='2027-01-13T12:00:00Z')
        regional=offer('zoo-discount','Blank Park Zoo','Des Moines',ZOO,'Discounted admission',category='attraction',regionalStates=['IA'],statewideTravel=True,nationalTravel=True)
        existing={'version':1,'offers':[a,fixed,changed,failed,stale,expired,disabled,recent,regional]}
        registry={'sources':[source(a,['ottumwa','$5','qualifying order']),source(fixed,['ottumwa','$3','qualifying order']),source(changed,['ottumwa','$9','qualifying order']),source(failed,['ankeny','$5','pizza']),source(stale,['ankeny','$6','pizza']),source(expired,['ankeny','$7','pizza']),source(disabled,['ottumwa','$5','order']),source(recent,['ottumwa','$4','order']),source(regional,['des moines','discounted','admission'])]}
        n={'id':'national-mcd','url':MCD,'title':'National $5 off','terms':'Qualifying national order','expires':'2027-01-02T12:00:00Z','evidenceTerms':['national','$5','qualifying order']}
        expired_n={**n,'id':'national-ended','expires':'2026-12-31T12:00:00Z'}
        ld={'@context':'https://schema.org','@type':'Offer','name':'Save $4 on a meal','description':'Save $4 on a qualifying meal, participating US stores','validFrom':'2026-12-31T00:00:00Z','validThrough':'2027-01-05T00:00:00Z','price':'5','priceCurrency':'USD','eligibleRegion':'US','seller':{'name':'McDonald’s'}}
        (fixtures/'mcd.html').write_text('<p>Ottumwa national $5 qualifying order; $3 qualifying order</p><a href="/us/en-us/new-offers.html">New offers</a><script type="application/ld+json">'+json.dumps(ld)+'</script>')
        (fixtures/'zoo.html').write_text('<p>Des Moines discounted admission</p>')
        write(fixtures/'index.json',{MCD:{'file':'mcd.html'},HOLD:{'error':'source timed out'},ZOO:{'file':'zoo.html'}})
        data={'feed':existing,'registry':registry,'reviewed':[],'national-registry':[n,expired_n],'previous-national':{'schema':1,'offers':{}},'matrix':{'version':1,'campaigns':[]},'menu':{'campaigns':[]},'metro':{},'seeds':{'officialIndexes':[{'state':'IA','city':'Ottumwa','merchant':'mcdonalds','url':MCD,'approvedForDiscovery':True}]},'chain-registry':[{'brand':'mcdonalds','url':MCD,'category':'restaurant'}],'chain-presence':{'towns':{'ia/ottumwa':{'brands':['mcdonalds'],'observedAt':'2026-12-30T00:00:00Z','sourceFetchedAt':'2026-12-25T00:00:00Z'},'ia/ankeny':{'brands':['mcdonalds'],'observedAt':'2026-12-01T00:00:00Z','sourceFetchedAt':'2026-12-01T00:00:00Z'}}}}
        cmd=[sys.executable,str(HERE/'weekly_deal_quality.py'),'--fixture',str(fixtures),'--now',NOW,'--sitemap',str(sitemap),'--out',str(out),'--max-requests','3','--discovery-limit','1']
        for name,value in data.items():
            f=root/(name+'.json');write(f,value);cmd.extend(['--'+name,str(f)])
        result=subprocess.run(cmd,capture_output=True,text=True)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        quality=load(out/'deal-quality.json');self.assertEqual(quality['publication'],'none');self.assertEqual(quality['requestBudget']['uniqueAttempts'],3)
        self.assertGreaterEqual(quality['requestBudget']['cachedReuses'],2)
        self.assertEqual(quality['exactSourceRefreshes'],3)
        new=load(out/'local-specials.json');by={r['id']:r for r in new['offers']}
        self.assertEqual(len(by),len(existing['offers']))
        self.assertEqual(by[a['id']]['endsAt'],'2027-01-15T12:00:00+00:00')
        self.assertEqual(by[fixed['id']]['endsAt'],fixed['endsAt'])
        for unchanged in [changed,failed,stale,expired,disabled,recent]:self.assertEqual(by[unchanged['id']],unchanged)
        self.assertEqual(set(load(out/'nationalSavingsFreshness.json')['offers']),{'national-mcd'})
        self.assertEqual(quality['newChainCandidatesNotPublished'],1)
        self.assertEqual(quality['newSourceLinksNotPublished'],1)
        self.assertEqual(quality['gapTownCount'],4)
        self.assertEqual(quality['coverage']['townRoutes'],4)
        rows={r['slug']:r for r in load(out/'town-coverage.json')['towns']}
        self.assertEqual(rows['ottumwa']['datedLocalOffers'],4)
        self.assertEqual(rows['ankeny']['datedLocalOffers'],1)
        self.assertEqual(rows['ankeny']['regionalAttractions'],1)
        # Independent release-side check, not simply the output generator asserting itself.
        geo=coordinates(ROOT/'project/project/public/data/us-zcta-2024.csv',ROOT/'project/project/public/data/us-promotion-market-zips.tsv')
        compare_local(existing,new,load(out/'scouted.json'),[],towns_from_sitemap(sitemap),geo,when(NOW))
        self.assertTrue(load(out/'chain-source-review.json')['chains'][0]['candidateTownLocations']==[{'state':'IA','slug':'ottumwa'}])
if __name__=='__main__':unittest.main()
