#!/usr/bin/env python3
"""Check each shared corporate offer source once, then join to existing town
directory evidence. A chain presence is NOT proof of offer eligibility. Only
a reviewed exact store-offer match may enter the publishable town feed.
No Supabase or writes to public content; never extend expiry on a guess."""
import argparse, datetime as dt, json, pathlib
from local_offer_scout import fetch, safe_url, slug, UTC, towns_from_sitemap, LD, nodes, short, when
from discover_coupon_sources import official_links, visible, bounded_priority
from corporate_directory_export import brand_for

def explicit_us(region):
    if isinstance(region,str):return region.strip().casefold() in ('us','usa','united states','united states of america')
    if isinstance(region,dict) and region.get('@type')=='Country':return explicit_us(region.get('name') or region.get('identifier') or region.get('addressCountry'))
    return False

def structured_chain_candidates(html,brand,url,now):
    parser=LD();parser.feed(html);rows=[]
    for item in nodes(parser.scripts):
        types=item.get('@type',[])
        if isinstance(types,str):types=[types]
        if 'Offer' not in types:continue
        try:
            name=short(item.get('name'),140);desc=short(item.get('description'),520)
            if not any(token in (name+' '+desc).casefold() for token in (' off','save ','discount','free ','deal','coupon','special')):continue
            start=when(item['validFrom']);end=when(item['validThrough'])
            if not start<=now<end:continue
            price=str(item.get('price',''))
            if item.get('priceCurrency')!='USD' or not __import__('re').fullmatch(r'\d+(?:\.\d{1,2})?',price):continue
            seller=item.get('seller',{});seller=seller.get('name') if isinstance(seller,dict) else None
            if seller and brand_for(seller,url)!=brand:continue
            rows.append({'merchant':brand,'title':name,'description':desc,'priceUSD':price,'sourceUrl':url,'startsAt':item['validFrom'],'endsAt':item['validThrough'],'verifiedAt':now.isoformat(timespec='seconds'),'approvedForPublication':False,'nationalScopeVerified':bool(seller and brand_for(seller,url)==brand and explicit_us(item.get('eligibleRegion'))),'hold':'Confirm location/redeemability, price basis, and image rights; discovery does not prove national eligibility.'})
        except (TypeError,ValueError,KeyError):continue
    return rows

def scan(master, places, towns, now, get=fetch, live=False, offset=0, limit=15, coverage=None):
    registry={}
    for row in master:
        brand=row['brand']; url=row['url']
        if brand in registry or brand_for(brand,url)!=brand:raise ValueError('unapproved/duplicate master source: '+brand)
        registry[brand]=row
    matches={brand:set() for brand in registry}
    for p in places:
        brand=brand_for(p.get('merchant',''),p.get('website'))
        key=(p.get('state'),slug(p.get('city','')))
        if brand in matches and key in towns:matches[brand].add(key)
    rows=list(registry.values())
    if not rows:return {'chains':[],'towns':len(towns)}
    results=[]; cache={}
    shortfalls={(r['state'],r['slug']):r.get('localOfferShortfall',0) for r in (coverage or {}).get('towns',[])}
    selected=bounded_priority(rows,lambda r:sum(shortfalls.get(k,0) for k in matches[r['brand']]),offset,limit) if coverage is not None else (rows[offset%len(rows):]+rows[:offset%len(rows)])[:limit]
    for row in selected:
        brand=row['brand'];url=row['url'];status='queued';links=[];offers=[]
        if live:
            try:
                if url not in cache:cache[url]=get(url)
                html=cache[url]; body=visible(html)
                links=official_links(html,url)
                offers=structured_chain_candidates(html,brand,url,now)
                facts=row.get('facts',[])
                status='facts-present-review-location-and-expiry' if facts and all(f.casefold() in body for f in facts) else 'source-checked-review-current-offers'
                if facts and not all(f.casefold() in body for f in facts):status='changed-or-hidden-hold'
            except Exception:status='unavailable-hold'
        results.append({'brand':brand,'category':row['category'],'sourceUrl':url,'status':status,'candidateTownLocations':[{'state':state,'slug':city} for state,city in sorted(matches[brand])],'officialOfferLinks':links,'structuredOfferCandidates':offers,'approvedForPublication':False})
    return {'checkedAt':now.isoformat(),'towns':len(towns),'registeredChains':len(registry),'uniqueSourceRequests':len(cache),'nextOffset':offset+limit if coverage is not None else (offset+limit)%len(rows),'chains':results,'note':'Existing corporate directory matches are discovery leads only. Confirm exact store eligibility and campaign dates before publishing.'}
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--master',required=True);p.add_argument('--sitemap',required=True);p.add_argument('--business-export',required=True);p.add_argument('--out',required=True);p.add_argument('--coverage');p.add_argument('--live',action='store_true');p.add_argument('--limit',type=int,default=15);p.add_argument('--offset',type=int,default=0);a=p.parse_args()
    load=lambda p:json.loads(pathlib.Path(p).read_text())
    result=scan(load(a.master),load(a.business_export),towns_from_sitemap(a.sitemap),dt.datetime.now(UTC),live=a.live,offset=a.offset,limit=max(1,min(30,a.limit)),coverage=load(a.coverage) if a.coverage else None)
    pathlib.Path(a.out).write_text(json.dumps(result,indent=2)+'\n')
    print(f"{result['registeredChains']} master chains; {len(result['chains'])} checked/queued; {result['towns']} towns; {result['uniqueSourceRequests']} unique successful source reads")
