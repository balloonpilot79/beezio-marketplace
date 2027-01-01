#!/usr/bin/env python3
"""Only renew a known national offer after its specific first-party terms match.
New/changed terms, login-only pages, robots-blocked pages, and uncertain matches are held.
"""
import argparse,datetime as dt,json,pathlib
from local_offer_scout import fetch,UTC,VisibleText,when,safe_url

def recheck(rows,now,get=fetch,previous=None,minimum_age_days=0):
    old=(previous or {}).get('offers',{});result={};cache={};held=[]
    for row in rows:
        ident=row['id'];url=row['url'];expiry=row.get('expires')
        identity={k:row[k] for k in ('url','title','terms','expires')}
        if expiry and now>=when(expiry):continue
        prior=old.get(ident,{})
        try:
            seen=when(prior['verifiedAt'])
            if all(prior.get(k)==v for k,v in identity.items()) and seen<=now<seen+dt.timedelta(days=14):result[ident]=prior
        except (ValueError,KeyError,TypeError):pass
        if ident in result and now<when(result[ident]['verifiedAt'])+dt.timedelta(days=minimum_age_days):continue
        try:
            safe_url(url)
            if url not in cache:
                try:
                    parser=VisibleText();parser.feed(get(url));cache[url]=' '.join(' '.join(parser.parts).split()).casefold()
                except Exception:cache[url]=None
            body=cache[url]
            evidence=row.get('evidenceTerms',[])
            if not body or len(evidence)<3 or not all(isinstance(x,str) and x.casefold() in body for x in evidence):raise ValueError('exact terms absent')
            result[ident]={**identity,'verifiedAt':now.isoformat(timespec='seconds')}
        except Exception as e:held.append({'id':ident,'reason':str(e)[:120]})
    return {'schema':1,'offers':result},held

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--registry',required=True);p.add_argument('--previous');p.add_argument('--out',required=True);a=p.parse_args()
    load=lambda f:json.loads(pathlib.Path(f).read_text())
    result,held=recheck(load(a.registry),dt.datetime.now(UTC).replace(microsecond=0),previous=load(a.previous) if a.previous else None)
    pathlib.Path(a.out).write_text(json.dumps(result,indent=2)+'\n')
    print(f"{len(result['offers'])} exact currently verified national offer timestamps; {len(held)} held; no new terms inferred")
