#!/usr/bin/env python3
"""Weekly check of already approved physical locations, before discovering new ones.
No new menu description is inferred; changed or inaccessible pages retain only
their previous bounded freshness. Taco John's templates require exact grouped
ingredients and price evidence; otherwise their existing deadlines stand.
"""
import argparse,datetime as dt,json,pathlib,time,re
from urllib.parse import urlsplit
from local_offer_scout import fetch,UTC,towns_from_sitemap
from subway_location_menu_scout import evidence as subway_evidence
from chain_location_menu_scout import menu_evidence
from discover_coupon_sources import visible
from sync_menu_registry import sync

TACO_GROUPS={3:('beef crispy taco','tortilla chips','nacho cheese'),5:('beef crispy taco','bean burrito','chips','nacho cheese','small fountain drink'),7:('beef crispy','softshell tacos','beef nacho crunch burrito','chips','nacho cheese','small drink'),9:('beef crispy taco','stuffed grilled taco','combination burrito','chips','nacho cheese','small drink')}

def taco_terms_match(html):
    body=visible(html)
    for amount,phrases in TACO_GROUPS.items():
        starts=list(re.finditer(r'\$'+str(amount)+r'\s+deal\b',body))
        if not any(all(phrase in body[m.end():m.end()+420] for phrase in phrases) for m in starts):return False
    return True

def refresh(registry,towns,now,get=fetch,max_seconds=240):
    result=json.loads(json.dumps(registry));candidates=[];count=0;held=0;deadline=time.monotonic()+max_seconds
    for campaign in result['campaigns']:
        if not campaign.get('enabled'):continue
        # Oldest observations first, ensuring bounded fetches cannot starve the same town indefinitely.
        for row in sorted(campaign['locations'],key=lambda x:x['checkedAt']):
            key=(row['state'],row['slug'])
            if not row.get('enabled') or key not in towns or time.monotonic()>deadline:continue
            try:
                url=row['sourceUrl'];p=urlsplit(url)
                if campaign['id']=='subway-menu-of-day':
                    if p.hostname!='restaurants.subway.com' or p.scheme!='https' or not p.path.startswith('/united-states/'+key[0].lower()+'/'+key[1]+'/'):raise ValueError('wrong location source')
                    candidate=subway_evidence(get(url),*key,url,now)
                    if not candidate:raise ValueError('same location or price not proven')
                    candidates.append(candidate)
                elif campaign['id']=='taco-johns-menu':
                    if p.hostname!='locations.tacojohns.com' or p.scheme!='https' or not p.path.startswith('/'+key[0].lower()+'/'+key[1]+'/'):raise ValueError('wrong location source')
                    html=get(url)
                    if len(menu_evidence(html,*key,url,now))!=4 or not taco_terms_match(html):raise ValueError('exact menu compositions not confirmed')
                    row['checkedAt']=now.isoformat(timespec='seconds');row['reviewBy']=(now+dt.timedelta(days=14)).isoformat(timespec='seconds');count+=1
            except Exception:held+=1
    result,subway_count=sync(result,{'candidates':candidates},towns,now)
    return result,count+subway_count,held

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--registry',required=True);p.add_argument('--sitemap',required=True);p.add_argument('--out',required=True);a=p.parse_args()
 result,count,held=refresh(json.loads(pathlib.Path(a.registry).read_text()),towns_from_sitemap(a.sitemap),dt.datetime.now(UTC).replace(microsecond=0))
 pathlib.Path(a.out).write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n');print(f"{count} previously approved branch menus verified again; {held} held, switches and unsupported terms unchanged")
