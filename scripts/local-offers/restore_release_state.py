#!/usr/bin/env python3
"""Re-use evidence from the last successful same-repository Cloudflare release.
Tracked offer identity/terms and admin toggles always win. Prior evidence may
only renew matching static records or exact approved Subway location rows.
"""
import argparse,datetime as dt,json,pathlib,re
from urllib.parse import urlsplit
from local_offer_scout import UTC,when

def restore_feed(base,prior,now):
    old={x['id']:x for x in prior.get('offers',[]) if isinstance(x,dict) and 'id'in x}
    output=[]
    for row in base['offers']:
        previous=old.get(row['id']);current=dict(row)
        if previous:
            try:
                ignore={'verifiedAt','enabled','regionalTownKeys'}
                if row.get('expiryKind')=='review':ignore.add('endsAt')
                same=lambda o:{k:v for k,v in o.items() if k not in ignore}
                checked=when(previous['verifiedAt']);base_checked=when(row['verifiedAt'])
                if same(row)==same(previous) and base_checked<checked<=now and now<checked+dt.timedelta(days=14):
                    if row.get('expiryKind')=='review':
                        if when(previous['endsAt'])!=checked+dt.timedelta(days=14):raise ValueError('invalid prior review window')
                        current['endsAt']=previous['endsAt']
                    elif checked>=when(row['endsAt']):raise ValueError('merchant expired')
                    current['verifiedAt']=previous['verifiedAt']
            except (KeyError,ValueError,TypeError):pass
        output.append(current)
    return {'version':1,'offers':output}

def restore_menu(base,prior,now):
    output=json.loads(json.dumps(base));prior_by={c['id']:c for c in prior.get('campaigns',[])}
    for campaign in output['campaigns']:
        if campaign['id'] not in ('subway-menu-of-day','taco-johns-menu'):continue
        current={(x['state'],x['slug']):x for x in campaign['locations']}
        for old in prior_by.get(campaign['id'],{}).get('locations',[]):
            try:
                state=old['state'];slug=old['slug'];key=state,slug;url=urlsplit(old['sourceUrl'])
                if not re.fullmatch('[A-Z]{2}',state) or not re.fullmatch('[a-z0-9]+(?:-[a-z0-9]+)*',slug):continue
                host='restaurants.subway.com' if campaign['id']=='subway-menu-of-day' else 'locations.tacojohns.com'
                if url.scheme!='https' or url.hostname!=host or url.username or url.password or url.query or url.fragment or url.port not in (None,443) or old.get('url')!=old.get('sourceUrl'):continue
                prefix='/united-states/' if campaign['id']=='subway-menu-of-day' else '/'
                if not re.fullmatch(prefix+state.lower()+'/'+slug+'/[a-z0-9-]+/?',url.path):continue
                if campaign['id']=='taco-johns-menu' and key not in current:continue
                seen=dt.datetime.fromisoformat(old['checkedAt'].replace('Z','+00:00'));review=dt.datetime.fromisoformat(old['reviewBy'].replace('Z','+00:00'))
                if not seen<=now<review<=seen+dt.timedelta(days=14):continue
                if not isinstance(old.get('address'),str) or not re.search(r'\d',old['address']) or not isinstance(old.get('city'),str):continue
                existing=current.get(key)
                if existing and (existing['sourceUrl']!=old['sourceUrl'] or dt.datetime.fromisoformat(existing['checkedAt'].replace('Z','+00:00'))>=seen):continue
                safe={k:old[k] for k in ['state','slug','city','address','url','sourceUrl','checkedAt','reviewBy','enabled']}
                if existing:safe['enabled']=existing['enabled']
                # Prior off switches stay off. New rows require a separate prior verified record.
                current[key]=safe
            except (KeyError,ValueError,TypeError):continue
        campaign['locations']=list(current.values())
    return output

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--feed',required=True);p.add_argument('--menu',required=True);p.add_argument('--prior');p.add_argument('--out',required=True);a=p.parse_args()
 load=lambda p:json.loads(pathlib.Path(p).read_text());now=dt.datetime.now(UTC).replace(microsecond=0)
 prior=pathlib.Path(a.prior) if a.prior else None
 old=lambda name:load(prior/name) if prior and (prior/name).is_file() else {}
 out=pathlib.Path(a.out);out.mkdir(exist_ok=True,parents=True)
 (out/'local-specials.json').write_text(json.dumps(restore_feed(load(a.feed),old('local-specials.json'),now),indent=2,ensure_ascii=False)+'\n')
 (out/'corporateMenuCampaigns.json').write_text(json.dumps(restore_menu(load(a.menu),old('corporateMenuCampaigns.json'),now),indent=2,ensure_ascii=False)+'\n')
