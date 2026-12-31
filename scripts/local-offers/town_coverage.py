#!/usr/bin/env python3
"""Audit every existing town; no guesses, no publishing and no database reads."""
import argparse, datetime as dt, json, pathlib
from local_offer_scout import towns_from_sitemap, when, slug, UTC
from collections import Counter

def audit(feed,towns,now,registry,corporate_only=False):
    active={key:[] for key in towns}; regional={key:[] for key in towns}
    counts=Counter(); overdue=[]; next_expiry=[]
    registered={(row['state'],slug(row['city'])) for row in registry.get('sources',[]) if not corporate_only or __import__('corporate_policy').approved_merchant(row.get('merchant'))}
    for row in feed.get('offers',[]):
        if row.get('enabled') is False:counts['disabled']+=1;continue
        if corporate_only and not __import__('corporate_policy').approved_merchant(row.get('merchant')):counts['ownerPostingRequired']+=1;continue
        try:
            start,end,verified=map(when,(row['startsAt'],row['endsAt'],row['verifiedAt']))
            if not start<end or verified>=end or verified>now:counts['invalid']+=1;continue
        except (ValueError,KeyError,TypeError):
            counts['invalid']+=1;continue
        if end<=now:counts['expired']+=1;continue
        if now>=verified+dt.timedelta(days=14):counts['stale']+=1;continue
        if start>now:counts['upcoming']+=1;continue
        counts['active']+=1
        if (now-verified).days>=7:overdue.append({'id':row['id'],'lastVerified':row['verifiedAt'],'source':row['sourceUrl']})
        if end-now<=dt.timedelta(days=7):next_expiry.append({'id':row['id'],'endsAt':row['endsAt']})
        key=row['state'],slug(row['city'])
        if not row.get('travelOnly') and key in active:active[key].append(row)
        if row.get('category')=='attraction':
            keys=set(row.get('regionalTownKeys',[]))
            if row.get('statewideTravel') is True:keys.update(s.lower()+'/'+t for s,t in towns if s==row['state'])
            for k in keys:
                state,town=k.split('/',1); key2=state.upper(),town
                if key2!=key and key2 in regional and (row.get('audience')!='resident-only' or key2[0]==key[0]):regional[key2].append(row['id'])
    rows=[]
    for key,url in sorted(towns.items()):
        local=active[key]; categories=Counter(r.get('category','legacy') for r in local)
        rows.append({'state':key[0],'slug':key[1],'url':url,'categoryCounts':dict(categories),'datedLocalOffers':len(local),'regionalAttractions':len(set(regional[key])),'configuredSources':key in registered,'needsLocalOffers':not local,'earliestLocalExpiry':min((r['endsAt'] for r in local),default=None)})
    return {'asOf':now.isoformat(timespec='seconds'),'townRoutes':len(rows),'withDatedLocalOffers':sum(bool(r['datedLocalOffers']) for r in rows),'withoutDatedLocalOffers':sum(r['needsLocalOffers'] for r in rows),'withRegionalAttractions':sum(bool(r['regionalAttractions']) for r in rows),'registeredTownCount':len(set(towns)&registered),'feedCounts':dict(counts),'reverificationDue':overdue,'expiringWithin7Days':next_expiry,'towns':rows,'scope':'Static feed only. Excludes live merchant posts, editorial inventory, nationwide travel, and source finders. Regional matches are not local coupons.'}

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--feed',required=True);p.add_argument('--sitemap',required=True);p.add_argument('--registry',required=True);p.add_argument('--out',required=True);p.add_argument('--corporate-only',action='store_true');a=p.parse_args()
    result=audit(json.loads(pathlib.Path(a.feed).read_text()),towns_from_sitemap(a.sitemap),dt.datetime.now(UTC),json.loads(pathlib.Path(a.registry).read_text()),a.corporate_only)
    pathlib.Path(a.out).write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')
    print(f"{result['townRoutes']} routes; {result['withDatedLocalOffers']} have dated local static coupons; {result['withoutDatedLocalOffers']} still need local offers; {len(result['reverificationDue'])} rechecks due")
