#!/usr/bin/env python3
"""Bounded weekly offer review. Reuse verified adapters, never deploy or access DB."""
import argparse,collections,datetime as dt,json,pathlib,re,subprocess,time
from urllib.parse import urlunsplit
from urllib.error import HTTPError
from local_offer_scout import fetch,run,when,safe_url,towns_from_sitemap,UTC
from build_review_feed import build
from national_offer_recheck import recheck
from town_coverage import audit
from discover_coupon_sources import plan
from chain_source_monitor import scan
from region_coverage import coordinates,region_keys
from corporate_directory_export import brand_for
ROOT=pathlib.Path(__file__).resolve().parents[2]
SOURCES=ROOT/'scripts/local-offers'
APP=ROOT/'project/project'
def load(path):return json.loads(pathlib.Path(path).read_text())
def write(path,value):pathlib.Path(path).write_text(json.dumps(value,indent=2,ensure_ascii=False)+'\n')

class BoundedReader:
    """One cache, including failures, across exact local and corporate adapters."""
    def __init__(self,get,max_requests=96,max_seconds=480,clock=time.monotonic):
        self.get=get;self.cap=max_requests;self.clock=clock;self.deadline=clock()+max_seconds;self.cache={};self.reuses=0;self.denied=0;self.phase_held=0;self.blocked_hosts=set()
    def __call__(self,url):
        p=safe_url(url)
        if p.fragment:raise ValueError('fragment URL not accepted')
        key=urlunsplit(('https',p.hostname,p.path or '/',p.query,''))
        if key in self.cache:
            self.reuses+=1
            body,error=self.cache[key]
            if error:raise error
            return body
        if p.hostname in self.blocked_hosts:raise ValueError('host denied this run; no retry')
        if len(self.cache)>=self.cap or self.clock()>=self.deadline:
            self.denied+=1;raise ValueError('shared request/time budget exhausted; no refresh')
        try:body=self.get(key);self.cache[key]=(body,None);return body
        except Exception as exc:
            self.cache[key]=(None,exc)
            if (isinstance(exc,HTTPError) and exc.code in (401,403,429)) or 'robots excludes' in str(exc).lower():self.blocked_hosts.add(p.hostname)
            raise
    def phase(self,max_requests,max_seconds):
        start=len(self.cache);end=self.clock()+max_seconds
        def read(url):
            p=safe_url(url);key=urlunsplit(('https',p.hostname,p.path or '/',p.query,''))
            if key not in self.cache and (len(self.cache)-start>=max_requests or self.clock()>=end):
                self.phase_held+=1;raise ValueError('source phase budget reached; leave for next review')
            return self(url)
        return read
    def report(self):
        return {'uniqueAttempts':len(self.cache),'successful':sum(e is None for _,e in self.cache.values()),'failed':sum(e is not None for _,e in self.cache.values()),'cachedReuses':self.reuses,'budgetHeld':self.denied,'phaseHeld':self.phase_held,'requestLimit':self.cap,'deniedHosts':sorted(self.blocked_hosts)}

def fixture_get(folder):
    index=load(folder/'index.json')
    def get(url):
        row=index.get(url)
        if not isinstance(row,dict):raise ValueError('fixture has no evidence for URL')
        if row.get('error'):raise ValueError(str(row['error']))
        path=row.get('file','')
        if not re.fullmatch(r'[a-zA-Z0-9_.-]+\.html',path):raise ValueError('invalid fixture path')
        return (folder/path).read_text()
    return get

def review_order(registry,feed,now):
    old={r['id']:r for r in feed.get('offers',[])}
    defer={}
    def rank(src):
        ident=src.get('reviewCandidate',{}).get('id')
        row=old.get(ident)
        if row:
            try:
                verified,end=when(row['verifiedAt']),when(row['endsAt'])
                if row.get('enabled') is False:
                    defer[ident]='disabled by owner; no refresh';return (4,verified)
                if row.get('expiryKind')!='review' and end<=now:
                    defer[ident]='merchant expiration passed; no refresh';return (4,verified)
                if verified<=now<min(end,verified+dt.timedelta(days=7)):
                    defer[ident]='verified less than seven days ago; retain current evidence';return (3,verified)
                return (0,verified)
            except (ValueError,KeyError,TypeError):pass
        return (1 if ident else 2,now)
    ordered=sorted(registry.get('sources',[]),key=rank)
    due=[s for s in ordered if s.get('reviewCandidate',{}).get('id') not in defer and s.get('approvedForScout') is True]
    # A rotating quarter of sources gets a fair turn even when the oldest sources
    # remain unavailable for multiple weeks. The remaining slots favor aging evidence.
    if due:
        batch=max(1,len(due)//4);shift=int(now.timestamp()//604800)*batch%len(due)
        fair=(due[shift:]+due[:shift])[:batch]
        ordered=fair+[s for s in ordered if s not in fair]
    return {**registry,'sources':ordered},defer
def chain_places(presence,master,towns,now):
    """Existing directory evidence is a lead for source ranking, never redemption."""
    by_brand={r['brand']:r['url'] for r in master}
    places=[]
    for key,row in presence.get('towns',{}).items():
        try:
            state,slug=key.split('/',1);state=state.upper()
            if (state,slug) not in towns:continue
            seen,source=map(when,(row['observedAt'],row['sourceFetchedAt']))
            if not seen<=now<seen+dt.timedelta(days=14) or not source<=now<source+dt.timedelta(days=90):continue
            for brand in set(row.get('brands',[])):
                url=by_brand.get(brand)
                if url and brand_for(brand,url)==brand:
                    places.append({'state':state,'city':slug.replace('-',' '),'merchant':brand,'website':url,'source':'Existing directory presence; not store participation'})
        except (KeyError,ValueError,TypeError):continue
    return places

def execute(args):
    now=when(args.now) if args.now else dt.datetime.now(UTC).replace(microsecond=0)
    out=args.out.resolve()
    if out.exists() and any(out.iterdir()):raise ValueError('output directory must be new/empty')
    out.mkdir(parents=True,exist_ok=True)
    towns=towns_from_sitemap(args.sitemap)
    if not towns:raise ValueError('empty or invalid official town inventory')
    feed=load(args.feed);registry=load(args.registry)
    original_ids=[r['id'] for r in feed['offers']]
    if len(original_ids)!=len(set(original_ids)):raise ValueError('duplicate baseline IDs')
    reviewed_ids=[r.get('reviewCandidate',{}).get('id') for r in registry.get('sources',[]) if r.get('reviewCandidate',{}).get('id')]
    if len(reviewed_ids)!=len(set(reviewed_ids)):raise ValueError('duplicate reviewed source IDs')
    reader=BoundedReader(fixture_get(args.fixture) if args.fixture else fetch,args.max_requests,args.max_seconds)
    national_rows=load(args.national_registry)
    if len({r['id'] for r in national_rows})!=len(national_rows):raise ValueError('duplicate national registry ID')
    national,national_held=recheck(national_rows,now,get=reader.phase(24,120),previous=load(args.previous_national),minimum_age_days=7)
    write(out/'nationalSavingsFreshness.json',national)
    ordered,defer=review_order(registry,feed,now)
    write(out/'ordered-source-registry.json',ordered)
    scouted=run(args.sitemap,out/'ordered-source-registry.json',out/'scouted.json',now,True,True,max_seconds=args.max_seconds,get=reader.phase(64,300),defer_ids=defer)
    refreshed,transition=build(feed,load(args.reviewed),towns,now,scouted,True)
    geo=coordinates(args.zip_coordinates,args.market_zips)
    for row in refreshed['offers']:
        if row.get('regionalStates'):row['regionalTownKeys']=region_keys(row,towns,geo)
    write(out/'local-specials.json',refreshed)
    subprocess.run(['node',str(args.validator),str(out/'local-specials.json')],check=True)
    coverage=audit(refreshed,towns,now,registry,True,load(args.matrix),load(args.menu),load(args.metro))
    write(out/'town-coverage.json',coverage)
    exported=load(args.business_export) if args.business_export else []
    # Existing discovery adapters use their same source eligibility gates. The shared
    # budget includes these reads; candidate links and offers are never auto-published.
    offset=int(now.timestamp()//86400)*max(1,args.discovery_limit)
    queue=plan(towns,coverage,registry,exported,load(args.seeds),now,True,args.discovery_limit,offset,get=reader)
    master=load(args.chain_registry)
    places=exported+chain_places(load(args.chain_presence),master,towns,now)
    chains=scan(master,places,towns,now,get=reader,live=True,offset=offset,limit=args.discovery_limit,coverage=coverage)
    write(out/'discovery-queue.json',queue);write(out/'chain-source-review.json',chains)
    holds=collections.Counter(r.get('reason','unknown') for r in scouted['sources'] if r['status']=='held' or not r.get('candidates'))
    ids={r['id'] for r in refreshed['offers']}
    quality={'asOf':coverage['asOf'],'mode':'fixture' if args.fixture else 'review-only-live-read','publication':'none','localFeedRows':len(refreshed['offers']),'activeReviewedRows':coverage['feedCounts'].get('active',0),'exactSourceRefreshes':transition['exactSourceRechecksRefreshed'],'newPreviouslyReviewedInserts':transition['inserted'],'preservedExistingRows':len(set(original_ids)&ids),'transitionHolds':transition['held'],'nationalCurrentlyVerified':len(national['offers']),'nationalHeld':national_held,'localSourceHolds':dict(holds),'localNotDue':sum('less than seven days' in reason for reason in defer.values()),'requestBudget':reader.report(),'coverage':{k:coverage[k] for k in ('townRoutes','meetingLocalTarget','belowLocalTarget','totalLocalShortfall','withoutDatedLocalOffers','withPermanentFreeLocalAttractions','withRegionalAttractions','reverificationDue','expiringWithin7Days','feedCounts')},'nextSourceQueueCount':len(queue['queuedSourceJobs']),'gapTownCount':queue['gapTownCount'],'newExactCandidatesNotPublished':len(queue['officialOfferCandidates']),'newSourceLinksNotPublished':len(queue['discoveredOfficialPages']),'newChainCandidatesNotPublished':sum(len(c['structuredOfferCandidates']) for c in chains['chains'])}
    write(out/'deal-quality.json',quality)
    label='fixture URL lookups' if args.fixture else 'official URL attempts'
    print(f"{coverage['townRoutes']} towns; {coverage['meetingLocalTarget']} at six exact local offers; {coverage['belowLocalTarget']} below; {quality['exactSourceRefreshes']} reviewed offer rechecks; {reader.report()['uniqueAttempts']} bounded {label}; no publication.")
    return quality

def cli():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--sitemap',required=True,type=pathlib.Path);p.add_argument('--out',required=True,type=pathlib.Path)
    mode=p.add_mutually_exclusive_group(required=True);mode.add_argument('--live',action='store_true');mode.add_argument('--fixture',type=pathlib.Path)
    p.add_argument('--now',help='fixed test time (fixture only)')
    for flag,default in [('feed',APP/'public/data/local-specials.json'),('registry',SOURCES/'sources.json'),('reviewed',SOURCES/'reviewed-offers.json'),('national-registry',SOURCES/'national-offer-sources.json'),('previous-national',APP/'shared/nationalSavingsFreshness.json'),('matrix',APP/'shared/corporateCampaigns.json'),('menu',APP/'shared/corporateMenuCampaigns.json'),('metro',APP/'shared/menuMetroCoverage.json'),('seeds',SOURCES/'discovery-seeds.json'),('chain-registry',SOURCES/'chain-sources.json'),('chain-presence',APP/'shared/couponChainPresence.json'),('validator',APP/'scripts/validate-local-specials.mjs'),('zip-coordinates',APP/'public/data/us-zcta-2024.csv'),('market-zips',APP/'public/data/us-promotion-market-zips.tsv')]:p.add_argument('--'+flag,type=pathlib.Path,default=default)
    p.add_argument('--business-export',type=pathlib.Path)
    p.add_argument('--max-requests',type=int,default=96);p.add_argument('--max-seconds',type=int,default=480);p.add_argument('--discovery-limit',type=int,default=8)
    a=p.parse_args()
    if a.now and not a.fixture:p.error('--now is fixture-only')
    if not 1<=a.max_requests<=96 or not 1<=a.max_seconds<=480 or not 0<=a.discovery_limit<=8:p.error('bounded limits exceeded')
    execute(a)
if __name__=='__main__':cli()
