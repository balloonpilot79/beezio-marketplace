#!/usr/bin/env python3
"""Merge reviewed geographically eligible offers into a NEW static feed file.
Never modify the input or publish/deploy. Keep expired history intact; site hides expired offers.
"""
import argparse, datetime as dt, json, pathlib, re, subprocess, sys
from local_offer_scout import slug, when, towns_from_sitemap, safe_url
REVIEW_FIELDS=('verifiedOfferTerms','verifiedLocalRedemption','approvedForPublication','rightsCleared')

def build(existing,reviewed,towns,now,scouted=None,corporate_only=False):
    if existing.get('version')!=1 or not isinstance(existing.get('offers'),list):raise ValueError('invalid existing feed')
    results=list(existing['offers']); by_id={x['id']:x for x in results}; skipped=[]; inserted=0
    for item in reviewed:
        offer=item.get('offer',{}); ident=offer.get('id','<unknown>'); review=item.get('review',{})
        try:
            if corporate_only and not __import__('corporate_policy').approved_merchant(offer.get('merchant')):raise ValueError('independent merchant must publish its own deal')
            if any(review.get(key) is not True for key in REVIEW_FIELDS): raise ValueError('review gates incomplete')
            if not review.get('locationEvidenceUrl') or not review.get('offerEvidenceUrl'):raise ValueError('missing evidence')
            safe_url(review['locationEvidenceUrl']);safe_url(review['offerEvidenceUrl']);safe_url(offer['sourceUrl'])
            if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*',ident):raise ValueError('invalid offer id')
            if (offer['state'],slug(offer['city'])) not in towns:raise ValueError('not an existing town')
            start,end,checked=map(when,[offer['startsAt'],offer['endsAt'],offer['verifiedAt']])
            if not start<end or not checked<end or end<=now or checked>now:raise ValueError('invalid or expired offer')
            if (now-checked).total_seconds()>14*86400:raise ValueError('offer needs re-verification')
            if ident in by_id:
                if by_id[ident]!=offer:raise ValueError('conflicting existing ID; review separately')
                continue
            if any((x.get('city','').casefold(),x.get('state'),x.get('merchant','').casefold(),x.get('title','').casefold())==(offer['city'].casefold(),offer['state'],offer['merchant'].casefold(),offer['title'].casefold()) and when(x['startsAt'])<end and start<when(x['endsAt']) for x in results):raise ValueError('overlapping offer window')
            by_id[ident]=offer;results.append(offer);inserted+=1
        except (ValueError,KeyError,TypeError) as e:skipped.append({'id':ident,'reason':str(e)})
    # Weekly source rechecks may refresh a previously reviewed row only when
    # every fact except verifiedAt is identical. Never renew dates or publish
    # any novel candidate based on search alone.
    refreshed=0
    for candidate in (scouted or {}).get('candidates',[]):
        ident=candidate.get('id'); old=by_id.get(ident)
        if not old:continue
        try:
            review_only=old.get('expiryKind')=='review'
            excluded=('reviewStatus','reviewReason','verifiedAt','enabled','regionalTownKeys')+ (('endsAt',) if review_only else ())
            public={k:v for k,v in candidate.items() if k not in excluded}
            original={k:v for k,v in old.items() if k not in excluded}
            if public!=original:raise ValueError('source terms/location changed; manual review required')
            checked=when(candidate['verifiedAt']); end=when(old['endsAt'])
            if not when(old['verifiedAt']) < checked <= now:continue
            if review_only:
                end=when(candidate['endsAt'])
                if end != checked+dt.timedelta(days=14):raise ValueError('freshness cutoff mismatch')
            elif checked>=end or end<=now:continue
            new={**old,'verifiedAt':candidate['verifiedAt']}
            if review_only:new['endsAt']=candidate['endsAt']
            results[results.index(old)]=new;by_id[ident]=new;refreshed+=1
        except (ValueError,KeyError,TypeError) as e:skipped.append({'id':ident,'reason':str(e)})
    return {'version':1,'offers':results}, {'inserted':inserted,'exactSourceRechecksRefreshed':refreshed,'held':skipped,'existingPreserved':len(existing['offers'])}

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--existing',required=True);p.add_argument('--reviewed',required=True);p.add_argument('--sitemap',required=True);p.add_argument('--out',required=True);p.add_argument('--validator',required=True);p.add_argument('--scouted');p.add_argument('--corporate-only',action='store_true');a=p.parse_args()
 if pathlib.Path(a.out).resolve()==pathlib.Path(a.existing).resolve():sys.exit('Output must be a separate review file')
 old=json.loads(pathlib.Path(a.existing).read_text()); reviewed=json.loads(pathlib.Path(a.reviewed).read_text()); feed,report=build(old,reviewed,towns_from_sitemap(a.sitemap),dt.datetime.now(dt.timezone.utc).replace(microsecond=0),json.loads(pathlib.Path(a.scouted).read_text()) if a.scouted else None,a.corporate_only);out=pathlib.Path(a.out);temp=out.with_suffix('.tmp.json');temp.write_text(json.dumps(feed,indent=2,ensure_ascii=False)+'\n');r=subprocess.run(['node',a.validator,str(temp)],check=False)
 if r.returncode:temp.unlink(missing_ok=True);sys.exit('Existing Beezio validator failed: no review feed written')
 temp.replace(out);print(json.dumps(report,indent=2))
