#!/usr/bin/env python3
"""Bounded public first-party Subway menu discovery; review only, no writes or purchases."""
import argparse,datetime as dt,json,pathlib,re,time
from urllib.parse import urljoin,urlsplit
from local_offer_scout import fetch,towns_from_sitemap,UTC
from discover_coupon_sources import Links,visible
HOST='restaurants.subway.com'
ROOT='https://'+HOST+'/united-states'
def links(html,base,pattern):
 p=Links();p.feed(html);out={}
 for href,label in p.links:
  url=urljoin(base,href);u=urlsplit(url)
  if u.scheme!='https' or u.hostname!=HOST or u.username or u.password:continue
  path=re.sub('/+','/',u.path).rstrip('/')
  m=re.fullmatch(pattern,path)
  if m:out[m.groups()]='https://'+HOST+path
 return out
def evidence(html,state,town,url,now):
 body=visible(html);name=town.replace('-',' ')
 u=urlsplit(url);m=re.fullmatch('/united-states/([a-z]{2})/([a-z0-9-]+)/([a-z0-9-]+)',u.path)
 if u.hostname!=HOST or not m or m.group(1)!=state.lower() or m.group(2)!=town:return None
 if not re.search(r'\$\s*6\.99\s+meal of the day\b',body):return None
 address=re.search(r'your local '+re.escape(name)+r' subway(?:®)? restaurant at\s+(.{3,100}?)\s+brings\b',body)
 if not address:return None
 return {'state':state,'townSlug':town,'merchant':'Subway','title':'$6.99 Meal of the Day menu category','addressEvidence':address.group(1),'sourceUrl':url,'checkedAt':now.isoformat(),'reviewBy':(now+dt.timedelta(days=14)).isoformat(),'merchantExpiry':None,'approvedForPublication':False,'note':'Confirm selected-store price and representative photo rights; this is a menu category, not a universal coupon.'}
def scout(towns,now,get=fetch,limit=15,offset=0,pause=1):
 report={'checkedAt':now.isoformat(),'townCount':len(towns),'attemptedPages':0,'candidates':[],'held':[]}
 def read(url):
  if report['attemptedPages']>=limit:raise RuntimeError('request budget')
  report['attemptedPages']+=1
  if pause and report['attemptedPages']>1:time.sleep(pause)
  return get(url)
 try: states=links(read(ROOT),ROOT,r'/united-states/([a-z]{2})')
 except Exception as e:report['held'].append({'reason':str(e)[:160]});return report
 matched=sorted((key,url) for key,url in states.items() if any(s.lower()==key[0] for s,_ in towns))
 if matched: offset%=len(matched);matched=matched[offset:]+matched[:offset]
 for (state,),state_url in matched:
  if report['attemptedPages']>=limit:break
  try:
   cities=links(read(state_url),state_url,r'/united-states/([a-z]{2})/([a-z0-9-]+)')
   city_matches=sorted((key,url) for key,url in cities.items() if key[0]==state and (key[0].upper(),key[1]) in towns)
   if city_matches:
    city_offset=(offset//max(1,len(matched)))%len(city_matches);city_matches=city_matches[city_offset:]+city_matches[:city_offset]
   for (s,town),cityurl in city_matches:
    if s!=state or (s.upper(),town) not in towns or report['attemptedPages']>=limit:continue
    try:
     stores=links(read(cityurl),cityurl,r'/united-states/([a-z]{2})/([a-z0-9-]+)/([a-z0-9-]+)')
     for (ss,tt,_),url in sorted(stores.items()):
      if ss!=s or tt!=town or report['attemptedPages']>=limit:continue
      candidate=evidence(read(url),s.upper(),town,url,now)
      if candidate:report['candidates'].append(candidate);break
    except Exception as e:report['held'].append({'sourceUrl':cityurl,'reason':str(e)[:160]})
  except Exception as e:report['held'].append({'sourceUrl':state_url,'reason':str(e)[:160]})
 return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--sitemap',required=True);p.add_argument('--out',required=True);p.add_argument('--limit',type=int,default=15);p.add_argument('--offset',type=int,default=0);a=p.parse_args()
 r=scout(towns_from_sitemap(a.sitemap),dt.datetime.now(UTC).replace(microsecond=0),limit=max(1,min(25,a.limit)),offset=a.offset)
 pathlib.Path(a.out).write_text(json.dumps(r,indent=2)+'\n');print(f"{r['attemptedPages']} pages; {len(r['candidates'])} exact store menu candidates (review only)")
