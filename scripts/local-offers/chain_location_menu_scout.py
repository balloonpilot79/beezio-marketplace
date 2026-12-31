#!/usr/bin/env python3
"""Exact-location corporate menu discovery, bounded and fail-closed.
One official chain location tree -> Beezio town keys -> actual per-store menu.
These are public advertised menu prices, not coupon codes or merchant expiry.
Outputs review-only evidence, no Supabase or publication.
"""
import argparse,datetime as dt,json,pathlib,re,time
from urllib.parse import urljoin,urlsplit
from local_offer_scout import fetch,towns_from_sitemap,UTC,slug
from discover_coupon_sources import Links,visible
HOST='locations.tacojohns.com'
ROOT='https://'+HOST+'/'
AMOUNTS=(3,5,7,9)
def links(html,base,pattern):
 parser=Links();parser.feed(html);out={}
 for href,label in parser.links:
  url=urljoin(base,href);p=urlsplit(url)
  m=re.fullmatch(pattern,p.path)
  if p.scheme!='https' or p.hostname!=HOST or p.query or p.fragment or not m:continue
  out[m.groups()]=url
 return out
def menu_evidence(html,state,city,url,now):
 body=visible(html)
 expected=city.replace('-',' ')
 if 'taco john' not in body or ('menu '+expected) not in body:return []
 rows=[]
 for amount in AMOUNTS:
  if not re.search(r'\$'+str(amount)+r'\s+deal\b',body):continue
  # Exact published menu price and official physical restaurant page.
  rows.append({'state':state,'townSlug':city,'merchant':"Taco John's",'title':'$'+str(amount)+' menu deal','sourceUrl':url,'checkedAt':now.isoformat(timespec='seconds'),'reviewBy':(now+dt.timedelta(days=7)).isoformat(timespec='seconds'),'merchantExpiry':None,'sourceKind':'official-restaurant-advertised-menu','approval':'review exact item description and image rights before publication'})
 return rows
def scout(towns,now,get=fetch,max_pages=15,offset=0,pause=1.0):
 report={'checkedAt':now.isoformat(),'townCount':len(towns),'source':'Taco John’s official state/city/restaurant menus','pagesRead':0,'candidates':[],'held':[]}
 used=0
 def read(url):
  nonlocal used
  if used>=max_pages:raise RuntimeError('request budget')
  used+=1
  if pause and used>1:time.sleep(pause)
  html=get(url);report['pagesRead']+=1
  return html
 try:states=links(read(ROOT),ROOT,r'/index/([a-z]{2})/?')
 except Exception as e:report['held'].append({'reason':str(e)[:140]});return report
 matches=[(key,url) for key,url in states.items() if any(s.lower()==key[0] for s,_ in towns)]
 matches.sort()
 if matches:offset%=len(matches);matches=matches[offset:]+matches[:offset]
 for (state,),stateurl in matches:
  if used>=max_pages:break
  try:cities=links(read(stateurl),stateurl,r'/index/([a-z]{2})/([a-z0-9-]+)/?')
  except Exception as e:report['held'].append({'sourceUrl':stateurl,'reason':str(e)[:140]});continue
  city_matches=sorted((key,url) for key,url in cities.items() if key[0]==state and (key[0].upper(),key[1]) in towns)
  if city_matches:
   city_offset=(offset//max(1,len(matches)))%len(city_matches);city_matches=city_matches[city_offset:]+city_matches[:city_offset]
  for (s,city),cityurl in city_matches:
   if s!=state or (s.upper(),city) not in towns or used>=max_pages:continue
   try:
    stores=links(read(cityurl),cityurl,r'/([a-z]{2})/([a-z0-9-]+)/([a-z0-9-]+)/?')
    for (ss,cc,_),url in sorted(stores.items()):
     if ss!=s or cc!=city or used>=max_pages:continue
     try:report['candidates'].extend(menu_evidence(read(url),s.upper(),city,url,now))
     except Exception as e:report['held'].append({'sourceUrl':url,'reason':str(e)[:140]})
   except Exception as e:report['held'].append({'sourceUrl':cityurl,'reason':str(e)[:140]})
 report['attemptedPages']=used
 return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--sitemap',required=True);p.add_argument('--out',required=True);p.add_argument('--max-pages',type=int,default=15);p.add_argument('--offset',type=int,default=0);a=p.parse_args()
 out=scout(towns_from_sitemap(a.sitemap),dt.datetime.now(UTC),max_pages=max(1,min(a.max_pages,30)),offset=a.offset)
 pathlib.Path(a.out).write_text(json.dumps(out,indent=2,ensure_ascii=False)+'\n')
 print(f"{out['pagesRead']} permitted pages read; {len(out['candidates'])} menu evidence candidates, review only")
