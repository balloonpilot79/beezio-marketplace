import datetime as dt, json, pathlib, tempfile, unittest
from local_offer_scout import extract, run, when
class OfferScoutTest(unittest.TestCase):
    def setUp(self):
        self.now=when('2026-12-29T20:00:00Z')
        self.src={'merchant':'Demo Merchant','city':'Silverton','state':'OR','timezone':'America/Los_Angeles','url':'https://example.com/offer','sourceType':'official-merchant','approvedForScout':True}
    def offer(self,**changes):
        row={'@type':'Offer','name':'Demo offer','seller':{'name':'Demo Merchant'},'validFrom':'2026-12-29T09:00:00-08:00','validThrough':'2027-01-02T17:00:00-08:00','price':'10.99','priceCurrency':'USD'}; row.update(changes)
        return extract('<script type="application/ld+json">'+json.dumps(row)+'</script>',self.src,self.now)
    def test_dated_candidate(self):
        out,_=self.offer();self.assertEqual(len(out),1);self.assertEqual(out[0]['reviewStatus'],'needs-human-review')
    def test_bad_dates_and_seller(self):
        for bad in ({'validThrough':'2027-01-02'}, {'validThrough':'2026-12-28T00:00:00Z'}, {'validFrom':None},{'seller':{'name':'Other Store'}},{'priceCurrency':'EUR'},{'price':None}):
            with self.subTest(bad=bad): self.assertFalse(self.offer(**bad)[0])
    def test_chain_presence_is_not_eligibility(self):
        with tempfile.TemporaryDirectory() as t:
            p=pathlib.Path(t);(p/'sitemap.xml').write_text('<urlset><url><loc>https://beezio.co/directory/or/silverton</loc></url></urlset>');src={**self.src,'sourceScope':'chain','storeId':'123','locationEvidenceUrl':'https://example.com/store/123'};(p/'sources.json').write_text(json.dumps({'sources':[src]}));o=run(p/'sitemap.xml',p/'sources.json',p/'out.json',self.now,live=False);self.assertIn('verify offer applies',o['sources'][0]['reason']);self.assertFalse(o['candidates'])
    def test_wrong_town_held(self):
        with tempfile.TemporaryDirectory() as t:
            p=pathlib.Path(t);(p/'sitemap.xml').write_text('<urlset><url><loc>https://beezio.co/directory/mo/harrisonville</loc></url></urlset>');(p/'sources.json').write_text(json.dumps({'sources':[self.src]}));o=run(p/'sitemap.xml',p/'sources.json',p/'out.json',self.now,live=False);self.assertIn('town absent',o['sources'][0]['reason'])
if __name__=='__main__':unittest.main()

class RegionalCoverageTest(unittest.TestCase):
    def test_day_trip_radius_is_not_statewide(self):
        from region_coverage import region_keys
        offer={'city':'Orlando','state':'FL','category':'attraction','regionalStates':['FL','GA']}
        places={('FL','orlando'):'x',('FL','daytona-beach'):'y',('FL','miami'):'z',('IA','ottumwa'):'u',('GA','faraway'):'v'}
        geo={('FL','orlando'):(28.5,-81.4),('FL','daytona-beach'):(29.2,-81.0),('FL','miami'):(25.8,-80.2),('IA','ottumwa'):(41.0,-92.4),('GA','faraway'):(33.7,-84.4)}
        self.assertEqual(region_keys(offer,places,geo),['fl/daytona-beach'])

class TourismEvidenceTest(unittest.TestCase):
    def test_source_changes_and_expiration_hold(self):
        from local_offer_scout import dated_local_adapter
        offer={'city':'Kissimmee','state':'FL','merchant':'Demo Resort','timezone':'America/New_York','sourceUrl':'https://example.com/deal','startsAt':'2026-12-29T00:00:00-05:00','endsAt':'2027-04-01T00:00:00-04:00'}
        src={**{k:offer[k] for k in ('city','state','merchant','timezone')},'url':offer['sourceUrl'],'adapter':'reviewed-tourism-v1','evidenceTerms':['Demo Resort','March 31, 2027','third night free'],'reviewCandidate':offer}
        html='<h1>Demo Resort</h1><p>Valid March 31, 2027. Third night free.</p>'
        now=when('2026-12-30T00:00:00Z')
        candidates,_=dated_local_adapter(html,src,now)
        self.assertEqual(candidates[0]['reviewStatus'],'needs-human-review')
        self.assertFalse(dated_local_adapter(html.replace('March 31, 2027','March 29, 2027'),src,now)[0])
        self.assertFalse(dated_local_adapter(html,{**src,'city':'Daytona Beach'},now)[0])
        self.assertFalse(dated_local_adapter(html,src,when('2027-04-01T04:00:00Z'))[0])

class PublixStoreEvidenceTest(unittest.TestCase):
    def test_exact_store_source_and_location_must_both_match(self):
        from unittest.mock import patch
        offer={'id':'test-publix','city':'Daytona Beach','state':'FL','merchant':'Publix','timezone':'America/New_York','sourceUrl':'https://www.publix.com/?setstorenumber=1664','startsAt':'2026-12-29T00:00:00-05:00','endsAt':'2027-01-01T00:00:00-05:00'}
        src={**{k:offer[k] for k in ('city','state','merchant','timezone')},'url':offer['sourceUrl'],'sourceType':'official-merchant','approvedForScout':True,'sourceScope':'chain','offerAppliesToStoreVerified':True,'storeId':'1664','locationEvidenceUrl':'https://www.publix.com/locations/1664-latitude-landings','adapter':'reviewed-publix-v1','evidenceTerms':['Latitude Landings','Daytona Beach, FL','$5 off your next purchase of $20+','must sign up by 12/31/2026'],'locationEvidenceTerms':['Store number: 1664','2630 LPGA Blvd','Daytona Beach, FL'],'reviewCandidate':offer}
        valid='<h1>Latitude Landings Daytona Beach, FL</h1><p>$5 off your next purchase of $20+. Must sign up by 12/31/2026.</p>'
        loc='<h1>Store number: 1664</h1><p>2630 LPGA Blvd, Daytona Beach, FL</p>'
        with tempfile.TemporaryDirectory() as t:
            p=pathlib.Path(t);(p/'sitemap.xml').write_text('<urlset><url><loc>https://beezio.co/directory/fl/daytona-beach</loc></url></urlset>');(p/'sources.json').write_text(json.dumps({'sources':[src]}))
            def check(landing,address,now):
                with patch('local_offer_scout.fetch',side_effect=[landing,address]):return run(p/'sitemap.xml',p/'sources.json',p/'out.json',when(now),live=True)['candidates']
            n='2026-12-30T10:00:00Z';self.assertEqual(len(check(valid,loc,n)),1)
            self.assertEqual(check(valid.replace('Daytona Beach','Orlando'),loc,n),[])
            self.assertEqual(check(valid,loc.replace('1664','1665'),n),[])
            self.assertEqual(check(valid.replace('12/31/2026','12/31/2027'),loc,n),[])
            self.assertEqual(check(valid,loc,'2027-01-01T05:00:00Z'),[])

class CoverageAuditTest(unittest.TestCase):
    def test_no_false_local_coverage_or_expired_rows(self):
        from town_coverage import audit
        base={'id':'a','city':'Tampa','state':'FL','category':'attraction','startsAt':'2026-12-20T00:00:00Z','endsAt':'2027-01-01T00:00:00Z','verifiedAt':'2026-12-20T00:00:00Z','sourceUrl':'https://example.com/offer','regionalTownKeys':['fl/orlando']}
        rows={('FL','tampa'):'x',('FL','orlando'):'y',('IA','ottumwa'):'z'}
        result=audit({'offers':[base,{**base,'id':'expired','endsAt':'2026-12-21T00:00:00Z'}]},rows,when('2026-12-30T00:00:00Z'),{'sources':[]})
        self.assertEqual(result['withDatedLocalOffers'],1);self.assertEqual(result['withoutDatedLocalOffers'],2)
        self.assertEqual(result['withRegionalAttractions'],1);self.assertEqual(result['feedCounts']['expired'],1)
        self.assertEqual(len(result['reverificationDue']),1)
        self.assertEqual(len(result['expiringWithin7Days']),1)

class ExactRecheckTest(unittest.TestCase):
    def test_refresh_only_unchanged_existing_terms(self):
        from build_review_feed import build
        base={'id':'a','city':'Tampa','state':'FL','sourceUrl':'https://example.com/offer','title':'Ten off','startsAt':'2026-12-20T00:00:00Z','endsAt':'2027-01-01T00:00:00Z','verifiedAt':'2026-12-20T00:00:00Z'}
        candidate={**base,'verifiedAt':'2026-12-29T00:00:00Z','reviewStatus':'needs-human-review'}
        params=({'version':1,'offers':[base]},[],{('FL','tampa'):'x'},when('2026-12-30T00:00:00Z'))
        feed,report=build(*params,{'candidates':[candidate]})
        self.assertEqual(report['exactSourceRechecksRefreshed'],1);self.assertEqual(feed['offers'][0]['verifiedAt'],candidate['verifiedAt'])
        for changed in ({'title':'Different offer'},{'endsAt':'2027-02-01T00:00:00Z'},{'city':'Orlando'},{'id':'unreviewed'}):
            feed,report=build(*params,{'candidates':[{**candidate,**changed}]})
            self.assertEqual(feed['offers'],[base]);self.assertEqual(report['exactSourceRechecksRefreshed'],0)

class GapDiscoveryTest(unittest.TestCase):
    def test_seeded_store_needs_selected_store_offer_expiry_and_location(self):
        from discover_coupon_sources import publix_candidate, official_links, plan
        seed={'city':'Pensacola','state':'FL','storeId':'1316','storeName':'Publix Super Market','address':'5055 N 9th Ave','timezone':'America/Chicago','locationUrl':'https://www.publix.com/locations/1316-publix-super-market'}
        loc='<h1>Publix Super Market</h1><p>Store number: 1316</p><p>5055 N 9th Ave Pensacola, FL</p>'
        coupon='<h1>Publix Super Market Pensacola, FL</h1><p>Club Publix $5 off your next purchase of $20+. Must sign up by 12/31/2026. In-store.</p>'
        n=when('2026-12-30T00:00:00Z')
        def fetch_fixture(url): return loc if '/locations/' in url else coupon
        row=publix_candidate(seed,n,fetch_fixture)
        self.assertEqual(row['offer']['endsAt'],'2027-01-01T00:00:00-06:00')
        self.assertFalse(row['review']['approvedForPublication'])
        for bad in (coupon.replace('Pensacola','Tampa'),coupon.replace('12/31/2026',''),coupon.replace('$20+','$10+')):
            with self.assertRaises(ValueError):publix_candidate(seed,n,lambda url:loc if '/locations/' in url else bad)
        with self.assertRaises(ValueError):publix_candidate(seed,when('2027-01-02T00:00:00Z'),fetch_fixture)
        self.assertEqual(official_links('<a href="/deals/1">Deals</a><a href="https://other.example.com/coupon">Coupon</a><a href="/login">Offers</a>','https://merchant.example.com/'),['https://merchant.example.com/deals/1'])
        towns={('FL','pensacola'):'a',('FL','tampa'):'b'}
        result=plan(towns,{'towns':[{'state':'FL','slug':'pensacola','needsLocalOffers':True}]},{'sources':[]},[],{'publixStores':[seed]},n)
        self.assertEqual(result['gapTownCount'],1);self.assertEqual(len(result['researchQueries'][0]['queries']),6);self.assertFalse(result['officialOfferCandidates'])

class CorporateDirectoryExportTest(unittest.TestCase):
    def test_brand_and_official_domain_both_required(self):
        from corporate_directory_export import brand_for
        from corporate_policy import approved_merchant
        self.assertEqual(brand_for('McDonald’s','https://www.mcdonalds.com/us/en-us/deals.html'),'mcdonalds')
        self.assertIsNone(brand_for('Local Burger Shop','https://local.example.com/'))
        self.assertIsNone(brand_for('Subway','https://subway.com.evil.example/'))
        self.assertTrue(approved_merchant('Publix'));self.assertFalse(approved_merchant('Godfrey’s Ale House'))
