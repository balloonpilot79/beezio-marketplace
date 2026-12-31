#!/usr/bin/env python3
"""Refresh the one approved Subway price template from exact first-party scanner evidence.
Keeps global and per-town user switches. No automatic publication of newly discovered
coupon terms, Taco John's meal compositions, source-only findings or unauthorized images.
"""
import argparse,datetime as dt,json,pathlib,re
from urllib.parse import urlsplit
from local_offer_scout import slug,UTC

def sync(registry,report,towns,now):
    result=json.loads(json.dumps(registry)); campaign=next(c for c in result['campaigns'] if c['id']=='subway-menu-of-day')
    known={(l['state'],l['slug']):l for l in campaign['locations']};changes=0
    for row in report.get('candidates',[]):
        key=(row.get('state'),row.get('townSlug'))
        if key not in towns or row.get('merchant')!='Subway' or row.get('title')!='$6.99 Meal of the Day menu category':continue
        if row.get('merchantExpiry') is not None:continue
        try:
            source=urlsplit(row['sourceUrl']);checked=dt.datetime.fromisoformat(row['checkedAt'].replace('Z','+00:00'));review=dt.datetime.fromisoformat(row['reviewBy'].replace('Z','+00:00'))
        except (KeyError,ValueError,TypeError):continue
        if source.scheme!='https' or source.hostname!='restaurants.subway.com' or source.username or source.password or source.query or source.fragment or source.port not in (None,443):continue
        if not re.fullmatch('/united-states/'+key[0].lower()+'/'+key[1]+'/[a-z0-9-]+',source.path):continue
        if not checked.tzinfo or not review.tzinfo or not now-dt.timedelta(hours=24)<=checked<=now or not checked+dt.timedelta(days=7)<=review<=checked+dt.timedelta(days=14):continue
        address=row.get('addressEvidence')
        if not isinstance(address,str) or not re.search(r'\d',address) or not 3<=len(address)<=100:continue
        old=known.get(key)
        if old and dt.datetime.fromisoformat(old['checkedAt'].replace('Z','+00:00'))>=checked:continue
        entry={'state':key[0],'slug':key[1],'city':old['city'] if old else key[1].replace('-',' ').title(),'address':old['address'] if old and old['sourceUrl']==row['sourceUrl'] else address,'url':row['sourceUrl'],'sourceUrl':row['sourceUrl'],'checkedAt':row['checkedAt'],'reviewBy':row['reviewBy'],'enabled':old['enabled'] if old else True}
        known[key]=entry;changes+=1
    campaign['locations']=list(known.values());return result,changes

if __name__=='__main__':
    from local_offer_scout import towns_from_sitemap
    p=argparse.ArgumentParser();p.add_argument('--registry',required=True);p.add_argument('--report',required=True);p.add_argument('--sitemap',required=True);p.add_argument('--output',required=True);a=p.parse_args()
    result,count=sync(json.loads(pathlib.Path(a.registry).read_text()),json.loads(pathlib.Path(a.report).read_text()),towns_from_sitemap(a.sitemap),dt.datetime.now(UTC))
    pathlib.Path(a.output).write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n');print(f"{count} exact Subway locations refreshed or added; global/local switches preserved")
