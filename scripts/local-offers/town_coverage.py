#!/usr/bin/env python3
"""Audit actual reviewed static campaign depth; no publishing or database reads."""
import argparse, datetime as dt, json, pathlib, re
from local_offer_scout import towns_from_sitemap, when, slug, UTC, safe_url
from collections import Counter
from corporate_policy import approved_merchant, normalized

TARGET=6
SHARED=pathlib.Path(__file__).resolve().parents[2]/'project/project/shared'

def expanded_feed(feed,matrix):
    """Mirror the managed campaign switches: disabled/invalid replaces legacy."""
    campaigns=matrix.get('campaigns',[]) if matrix.get('version')==1 else []
    managed={l.get('id') for c in campaigns for l in c.get('locations',[])}
    yield from (r for r in feed.get('offers',[]) if r.get('id') not in managed)
    for c in campaigns:
        if c.get('enabled') is not True:continue
        for l in c.get('locations',[]):
            try:
                if l.get('enabled') is not True or not all(l.get(k) for k in ('id','address','city','state')) or not re.fullmatch('[A-Z]{2}',l['state']):continue
                if safe_url(l['sourceUrl']).hostname not in c['officialHosts'] or not l['endsAt'].startswith(c['endLocal']) or when(l['endsAt'])<=when(l['verifiedAt']):continue
                yield {**{k:c[k] for k in ('merchant','title','priceLabel','category')},**l,'startsAt':l['verifiedAt'],'campaignId':c['id']}
            except (KeyError,TypeError,ValueError):continue

def identity(row):
    # Same commercial offer at multiple branches/URLs counts once in a town.
    # 'campaign' in legacy rows means seasonal tag, NOT campaign identifier.
    return (normalized(row.get('merchant')),normalized(row.get('title')),normalized(row.get('priceLabel')))

def audit(feed,towns,now,registry,corporate_only=False,matrix=None,menus=None,metro=None):
    active={key:{} for key in towns}; free_access={key:set() for key in towns}; regional={key:set() for key in towns}
    national=set(); seen_ids=set(); exact_menu={key:set() for key in towns}; nearby_menu={key:set() for key in towns}
    counts=Counter(); overdue=[]; next_expiry=[]
    registered={(row['state'],slug(row['city'])) for row in registry.get('sources',[]) if not corporate_only or approved_merchant(row.get('merchant'))}
    for row in expanded_feed(feed,matrix or {}):
        if row.get('enabled') is False:counts['disabled']+=1;continue
        if corporate_only and not approved_merchant(row.get('merchant')):counts['ownerPostingRequired']+=1;continue
        try:
            start,end,verified=map(when,(row['startsAt'],row['endsAt'],row['verifiedAt']))
            safe_url(row['sourceUrl'])
            if not start<end or verified>=end or verified>now:raise ValueError('invalid dates')
            key=row['state'],slug(row['city'])
            if not key[1] or not re.fullmatch('[A-Z]{2}',key[0]):raise ValueError('unknown scope')
            if not re.fullmatch('[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}',row['id']):raise ValueError('invalid id')
            if corporate_only and not all(identity(row)):raise ValueError('missing offer identity')
            if 'permanentFreeAccess' in row and (row['permanentFreeAccess'] is not True or row.get('category')!='attraction' or row.get('expiryKind')!='review'):raise ValueError('invalid free-access classification')
        except (ValueError,KeyError,TypeError):
            counts['invalid']+=1;continue
        if end<=now:counts['expired']+=1;continue
        if now>=verified+dt.timedelta(days=14):counts['stale']+=1;continue
        if start>now:counts['upcoming']+=1;continue
        if row.get('kind') in ('finder','reported-code','reported-offer'):
            counts['notVerifiedOffer']+=1;continue
        if (key,row['id']) in seen_ids:counts['duplicateIds']+=1;continue
        seen_ids.add((key,row['id']))
        counts['active']+=1
        effective_end=min(end,verified+dt.timedelta(days=14))
        if (now-verified).days>=7:overdue.append({'id':row['id'],'lastVerified':row['verifiedAt'],'source':row['sourceUrl']})
        if effective_end-now<=dt.timedelta(days=7):next_expiry.append({'id':row['id'],'endsAt':effective_end.isoformat()})
        campaign=identity(row) if all(identity(row)) else (row['id'],)
        if not row.get('travelOnly') and key in active:
            if row.get('permanentFreeAccess') is True:
                free_access[key].add(campaign)
                active[key].pop(campaign,None)
            elif campaign not in free_access[key]:
                active[key].setdefault(campaign,(row,effective_end))
        if row.get('category')=='attraction':
            keys=set(row.get('regionalTownKeys',[]))
            if row.get('statewideTravel') is True:keys.update(s.lower()+'/'+t for s,t in towns if s==row['state'])
            for k in keys:
                if not isinstance(k,str) or '/' not in k:continue
                state,town=k.split('/',1); key2=state.upper(),town
                # Explicit regional state scope required; legacy fixture compatibility
                # only for noncorporate reporting.
                states=row.get('regionalStates',[] if corporate_only else [key2[0]])
                if key2!=key and key2 in regional and key2[0] in states and (row.get('audience')!='resident-only' or key2[0]==key[0]):regional[key2].add(campaign)
        if row.get('nationalTravel') is True and row.get('category') in ('attraction','lodging') and row.get('audience')!='resident-only':national.add(campaign)
    metro=metro or {}; origins=metro.get('origins',{}); radius=metro.get('radiusMiles',0)
    for c in (menus or {}).get('campaigns',[]):
        if c.get('enabled') is not True or c.get('id') not in ('taco-johns-menu','subway-menu-of-day'):continue
        if corporate_only and not approved_merchant(c.get('merchant')):continue
        blocked={(l.get('state'),l.get('slug')) for l in c.get('locations',[]) if l.get('enabled') is not True}
        for l in c.get('locations',[]):
            try:
                point=l['state'],l['slug']; url=safe_url(l['url']); checked,review=map(when,(l['checkedAt'],l['reviewBy']))
                if l.get('enabled') is not True or not l.get('address') or point[1]!=slug(l['city']) or not checked<=now<min(review,checked+dt.timedelta(days=14)):continue
                if c['id']=='subway-menu-of-day' and (url.hostname!='restaurants.subway.com' or l['url']!=l['sourceUrl'] or not url.path.startswith('/united-states/'+point[0].lower()+'/'+point[1]+'/')):continue
                if c['id']=='taco-johns-menu' and url.hostname!='locations.tacojohns.com':continue
                if point in exact_menu:exact_menu[point].add(c['id'])
                for target,distance in origins.get(point[0].lower()+'/'+point[1],{}).items():
                    s,t=target.split('/',1); dest=s.upper(),t
                    if dest in nearby_menu and dest!=point and dest not in blocked and dest[0]==point[0] and 0<=distance<=radius:nearby_menu[dest].add(c['id'])
            except (KeyError,TypeError,ValueError):continue
    rows=[]
    for key,url in sorted(towns.items()):
        local=active[key]; categories=Counter(r.get('category','legacy') for r,_ in local.values())
        count=len(local); shortfall=max(0,TARGET-count)
        rows.append({'state':key[0],'slug':key[1],'url':url,'categoryCounts':dict(categories),'datedLocalOffers':count,'permanentFreeLocalAttractions':len(free_access[key]),'targetLocalOffers':TARGET,'localOfferShortfall':shortfall,'regionalAttractions':len(regional[key]-set(local)),'exactMenuCampaigns':len(exact_menu[key]),'nearbyMenuCampaigns':len(nearby_menu[key]-exact_menu[key]),'nationalTravelCampaigns':len(national-set(local)-free_access[key]-regional[key]),'nationalEverydayCampaigns':None,'configuredSources':key in registered,'needsLocalOffers':shortfall>0,'earliestLocalExpiry':min((e.isoformat() for _,e in local.values()),default=None)})
    return {'asOf':now.isoformat(timespec='seconds'),'targetLocalOffers':TARGET,'townRoutes':len(rows),'withDatedLocalOffers':sum(bool(r['datedLocalOffers']) for r in rows),'withoutDatedLocalOffers':sum(not r['datedLocalOffers'] for r in rows),'belowLocalTarget':sum(r['needsLocalOffers'] for r in rows),'meetingLocalTarget':sum(not r['needsLocalOffers'] for r in rows),'totalLocalShortfall':sum(r['localOfferShortfall'] for r in rows),'withPermanentFreeLocalAttractions':sum(bool(r['permanentFreeLocalAttractions']) for r in rows),'totalPermanentFreeLocalAttractions':sum(r['permanentFreeLocalAttractions'] for r in rows),'withRegionalAttractions':sum(bool(r['regionalAttractions']) for r in rows),'registeredTownCount':len(set(towns)&registered),'feedCounts':dict(counts),'reverificationDue':overdue,'expiringWithin7Days':next_expiry,'towns':rows,'scope':'Reviewed static feed and shared exact-location campaign registry only. Target counts distinct exact-local promotional or conditional savings, not permanently free public attractions (reported separately), menu tiers, nearby, regional, national travel, source finders, chain presence, or unconfirmed national checkout eligibility. National restaurant/fuel catalog not counted here. No live merchant posts or editorial inventory.'}

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--feed',required=True);p.add_argument('--sitemap',required=True);p.add_argument('--registry',required=True);p.add_argument('--out',required=True);p.add_argument('--corporate-only',action='store_true');a=p.parse_args()
    load=lambda path:json.loads(pathlib.Path(path).read_text())
    result=audit(load(a.feed),towns_from_sitemap(a.sitemap),dt.datetime.now(UTC),load(a.registry),a.corporate_only,load(SHARED/'corporateCampaigns.json'),load(SHARED/'corporateMenuCampaigns.json'),load(SHARED/'menuMetroCoverage.json'))
    pathlib.Path(a.out).write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')
    print(f"{result['townRoutes']} routes; {result['meetingLocalTarget']} meet the {TARGET}-deal target; {result['belowLocalTarget']} below target ({result['totalLocalShortfall']} local deals short); {len(result['reverificationDue'])} rechecks due")
