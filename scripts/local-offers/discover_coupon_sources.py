#!/usr/bin/env python3
"""Bounded, first-party coupon discovery for ALL Beezio town gaps.
Reads official merchant/DMO sites and a local directory export, never Supabase
or search-engine scraping. Outputs candidate evidence; does not publish.
"""
import argparse, datetime as dt, json, pathlib, re
from html.parser import HTMLParser
from urllib.parse import urljoin,urlsplit
from zoneinfo import ZoneInfo
from corporate_policy import approved_merchant
from local_offer_scout import towns_from_sitemap, safe_url, slug, fetch, VisibleText, UTC, when

CATEGORIES=('restaurant coupons','fast food promo codes','grocery weekly ad','fuel rewards','lodging offers','attraction tickets discounts')
HINT=re.compile(r'\b(deals?|coupons?|offers?|specials?|promotions?|savings|weekly[- ]ads?)\b',re.I)
class Links(HTMLParser):
    def __init__(self):super().__init__();self.links=[];self.current=None
    def handle_starttag(self,tag,attrs):
        if tag=='a' and dict(attrs).get('href'): self.current=[dict(attrs)['href'],[]]
    def handle_data(self,data):
        if self.current:self.current[1].append(data)
    def handle_endtag(self,tag):
        if tag=='a' and self.current:self.links.append((self.current[0],' '.join(self.current[1])));self.current=None

def official_links(html,url):
    parser=Links();parser.feed(html); host=safe_url(url).hostname
    result=[]
    for href,text in parser.links:
        try:
            target=urljoin(url,href);p=safe_url(target)
            if p.hostname!=host or not HINT.search((p.path+' '+text).replace('/',' ').replace('-',' ')):continue
            if re.search(r'/(account|login|checkout|cart|search)(/|\?|$)',p.path,re.I):continue
            if not p.fragment and target!=url and target not in result:result.append(target)
        except (ValueError,TypeError):continue
    return result[:25]

def visible(html):
    reader=VisibleText();reader.feed(html);return ' '.join(' '.join(reader.parts).split()).casefold()

def publix_candidate(seed,now,get=fetch):
    """Discover exact current offer on selected store, not a nationwide inference.
    New promos that differ in wording/conditions are held, never guessed.
    """
    loc=seed['locationUrl'];store=str(seed['storeId'])
    if safe_url(loc).hostname!='www.publix.com' or not urlsplit(loc).path.startswith('/locations/'+store+'-'):raise ValueError('store URL mismatch')
    name=seed['storeName'];city=seed['city'];state=seed['state'];address=seed['address'];postal=seed.get('postalCity',city)
    loc_terms=[f'Store number: {store}',address,f'{postal}, {state}',name]
    lt=visible(get(loc))
    if not all(k.casefold() in lt for k in loc_terms):raise ValueError('exact store location facts missing')
    selected=f'https://www.publix.com/?setstorenumber={store}'
    text=visible(get(selected))
    if not all(k.casefold() in text for k in [name,f'{postal}, {state}','$5 off your next purchase of $20+']):raise ValueError('no store-matched reviewed campaign')
    match=re.search(r'must sign up by (\d{1,2}/\d{1,2}/\d{4})',text)
    if not match:raise ValueError('no explicit enrollment cutoff')
    cutoff=dt.datetime.strptime(match.group(1),'%m/%d/%Y').date()
    zone=ZoneInfo(seed['timezone']);end=dt.datetime.combine(cutoff+dt.timedelta(days=1),dt.time.min,zone)
    if not now<end:raise ValueError('expired')
    # Only the exact known campaign mechanism; date changes re-enter review.
    if not all(k in text for k in ['club publix','in-store']):raise ValueError('redemption terms incomplete')
    stamp=now.isoformat(timespec='seconds')
    row={'id':f"{slug(city)}-publix-{store}-club-welcome-{cutoff.year}-{cutoff.month:02d}-{cutoff.day:02d}",'city':city,'state':state,'merchant':'Publix','title':'Join Club Publix: $5 off a $20+ purchase','description':f'New Club Publix members: the {name} location at {address} advertises $5 off your next qualifying in-store purchase of $20 or more. Register by {cutoff.strftime("%b %d")}; check your Club Publix account for redemption deadline, restrictions and checkout requirements.','priceLabel':'$5 off $20+','startsAt':stamp,'endsAt':end.isoformat(timespec='seconds'),'timezone':seed['timezone'],'sourceUrl':selected,'verifiedAt':stamp,'availabilityLabel':f'Sign up by {cutoff.strftime("%b %d")} · new members · in-store only','category':'grocery'}
    return {'offer':row,'review':{'verifiedOfferTerms':True,'verifiedLocalRedemption':True,'rightsCleared':False,'approvedForPublication':False,'locationEvidenceUrl':loc,'offerEvidenceUrl':selected},'registryCandidate':{'city':city,'state':state,'merchant':'Publix','timezone':seed['timezone'],'url':selected,'sourceType':'official-merchant','approvedForScout':True,'sourceScope':'chain','offerAppliesToStoreVerified':True,'storeId':store,'locationEvidenceUrl':loc,'adapter':'reviewed-publix-v1','evidenceTerms':[name,f'{postal}, {state}','$5 off your next purchase of $20+',f'must sign up by {match.group(1)}'],'locationEvidenceTerms':loc_terms,'reviewCandidate':row}}

def bounded_priority(jobs,score,offset,limit):
    """Allocate 1/4 of the existing cap to all jobs, 3/4 to largest gaps.
    The full rotation advances by its allocated slots, not the entire cap.
    This prevents a 20-job list/20-slot daily offset from starving low tiers.
    """
    n=min(max(0,limit),len(jobs))
    if not n:return []
    fairness=max(1,n//4); priority_slots=n-fairness
    run=max(0,offset)//max(1,limit)
    def rotate(items,step):
        if not items:return []
        start=step%len(items);return items[start:]+items[:start]
    fair=rotate(jobs,run*fairness)
    max_score=max(map(score,jobs))
    high=[job for job in jobs if score(job)==max_score and max_score>0]
    priority=rotate(high,run*max(1,priority_slots))
    selected=fair[:fairness]
    for job in [*priority,*fair]:
        if job not in selected:selected.append(job)
        if len(selected)==n:break
    return selected[:n]

def plan(towns,coverage,registry,local_export,seeds,now,live=False,limit=12,offset=0,get=fetch):
    shortfalls={(r['state'],r['slug']):r.get('localOfferShortfall',6 if r.get('needsLocalOffers') else 0) for r in coverage.get('towns',[])}
    no_local={k for k,v in shortfalls.items() if v>0}
    ordered=sorted(towns,key=lambda k:(-shortfalls.get(k,0),k))
    searches=[{'state':s,'slug':c,'townUrl':towns[(s,c)],'queries':[f'{c.replace("-"," ")} {s} {cat} official merchant' for cat in CATEGORIES]} for s,c in ordered if (s,c) in no_local]
    known={(x['state'],slug(x['city']),x.get('url')) for x in registry.get('sources',[])}
    sources=[]; seen=set()
    for item in [*seeds.get('officialIndexes',[]),*[row for row in local_export if approved_merchant(row.get('merchant'))]]:
        try:
            key=item['state'],slug(item['city']);url=item.get('url') or item.get('website');safe_url(url)
            if key not in towns or item.get('approvedForDiscovery') is not True or (key,url) in seen:continue
            seen.add((key,url));sources.append({**item,'url':url})
        except (ValueError,KeyError,TypeError):continue
    jobs=[('publix',x) for x in seeds.get('publixStores',[]) if (x['state'],slug(x['city'])) in towns]+[('index',x) for x in sources]
    jobs.sort(key=lambda j:(j[1]['state'],slug(j[1]['city']),j[0]))
    total=len(jobs)
    jobs=bounded_priority(jobs,lambda j:shortfalls.get((j[1]['state'],slug(j[1]['city'])),0),offset,limit)
    held=[]; verified=[]; discovered=[]
    for kind,item in jobs[:limit]:
        if not live:continue
        try:
            if kind=='publix':verified.append(publix_candidate(item,now,get));continue
            for link in official_links(get(item['url']),item['url']):
                if (item['state'],slug(item['city']),link) not in known:
                    discovered.append({'state':item['state'],'city':item['city'],'merchant':item.get('merchant'),'sourceUrl':link,'discoveredFrom':item['url'],'corporateOnly':True,'reviewStatus':'needs-offer-location-and-date-review','approvedForPublication':False})
        except Exception as e:held.append({'city':item['city'],'state':item['state'],'source':item.get('url') or item.get('locationUrl'),'reason':str(e)})
    return {'asOf':now.isoformat(timespec='seconds'),'towns':len(towns),'gapTownCount':len(searches),'researchQueries':searches,'configuredDiscoveryJobs':total,'queuedSourceJobs':[{'kind':kind,'state':item['state'],'city':item['city'],'merchant':item.get('merchant'),'url':item.get('url') or item.get('locationUrl'),'localOfferShortfall':shortfalls.get((item['state'],slug(item['city'])),0)} for kind,item in jobs],'processedJobs':min(limit,len(jobs)) if live else 0,'nextOffset':offset+limit if total else 0,'officialOfferCandidates':verified,'discoveredOfficialPages':discovered,'held':held,'publication':'Review only; no database writes; no copied creative; location, terms and rights required.'}

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--sitemap',required=True);p.add_argument('--coverage',required=True);p.add_argument('--registry',required=True);p.add_argument('--seeds',required=True);p.add_argument('--business-export');p.add_argument('--out',required=True);p.add_argument('--live',action='store_true');p.add_argument('--limit',type=int,default=8);p.add_argument('--offset',type=int,default=0);a=p.parse_args()
    load=lambda path:json.loads(pathlib.Path(path).read_text())
    result=plan(towns_from_sitemap(a.sitemap),load(a.coverage),load(a.registry),load(a.business_export) if a.business_export else [],load(a.seeds),dt.datetime.now(UTC),a.live,min(20,max(1,a.limit)),a.offset)
    pathlib.Path(a.out).write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')
    print(f"{result['gapTownCount']} gaps; {result['configuredDiscoveryJobs']} discovery jobs; {len(result['officialOfferCandidates'])} matched offers; {len(result['discoveredOfficialPages'])} official pages for review")
