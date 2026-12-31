#!/usr/bin/env python3
"""Read existing public directory evidence, not a new maps scrape.
Positive chain-presence hints are not proof a franchise accepts an offer.
Only approved exact business names, matching state/town and schema; no write to Supabase.
"""
import argparse,concurrent.futures as futures,datetime as dt,json,pathlib,re,threading,time
from urllib.request import Request,urlopen
from local_offer_scout import towns_from_sitemap,UTC
from corporate_policy import normalized

ROOT='https://jzciypbdqkuwrepbfipx.supabase.co/storage/v1/object/public/directory-public/v1/'
ALIASES={
 'caseys':('caseys','caseys general store'),'pilot':('pilot','pilot travel center','pilot flying j','flying j'),
 'loves':('loves','loves travel stop','loves travel stops','loves country store'),
 'amc':('amc theatres','amc theater','amc classic','amc dine in','amc'),'cinemark':('cinemark',),'regal':('regal cinemas','regal cinema','regal'),
 'target':('target','super target'),'dominos':('dominos','dominos pizza'),'mcdonalds':('mcdonalds',),'subway':('subway',),
 'burger king':('burger king',),'taco bell':('taco bell',),'arbys':('arbys',),'popeyes':('popeyes','popeyes louisiana kitchen'),
 'panda express':('panda express',),'taco johns':('taco johns',),'texas roadhouse':('texas roadhouse',),
 'applebees':('applebees','applebees grill and bar'),'chilis':('chilis','chilis grill and bar'),'olive garden':('olive garden',),
 'wendys':('wendys',),'buffalo wild wings':('buffalo wild wings',),'pancheros':('pancheros','pancheros mexican grill'),
 'shell':('shell',),'hy vee':('hy vee','hyvee'),
 'chick fil a':('chick fil a',), 'chipotle':('chipotle', 'chipotle mexican grill'), 'cracker barrel':('cracker barrel', 'cracker barrel old country store'), 'dairy queen':('dairy queen', 'dairy queen grill and chill'), 'dennys':('dennys',), 'dunkin':('dunkin', 'dunkin donuts'), 'fazolis':('fazolis',), 'hardees':('hardees',), 'ihop':('ihop', 'international house of pancakes'), 'jack in the box':('jack in the box',), 'jersey mikes':('jersey mikes', 'jersey mikes subs'), 'jimmy johns':('jimmy johns',), 'kfc':('kfc', 'kentucky fried chicken'), 'little caesars':('little caesars', 'little caesars pizza'), 'outback steakhouse':('outback steakhouse',), 'panera bread':('panera bread',), 'papa johns':('papa johns', 'papa johns pizza'), 'pizza hut':('pizza hut',), 'red lobster':('red lobster',), 'wingstop':('wingstop',),
}
REVERSE={name:key for key,names in ALIASES.items() for name in names}
def matched_brand(name,category):
    if not isinstance(name,str):return None
    brand=REVERSE.get(normalized(name))
    if category=='restaurants' and brand in {'amc','cinemark','regal','target','shell','hy vee'}:return None
    return brand

class Bounded:
    def __init__(self,max_bytes=15_000_000):
        self.read=0;self.limit=max_bytes;self.lock=threading.Lock();self.deadline=time.monotonic()+150
    def __call__(self,path,cap=350_000):
        with self.lock:
            if time.monotonic()>self.deadline:raise ValueError('snapshot time budget')
            if self.read+cap>self.limit:raise ValueError('snapshot read budget')
            self.read+=cap
        try:
            with urlopen(Request(ROOT+path,headers={'User-Agent':'Beezio directory coverage / low-volume read'}),timeout=10) as r:
                if r.geturl()!=ROOT+path:raise ValueError('unexpected redirect')
                b=r.read(cap+1)
            if len(b)>cap:raise ValueError('oversized snapshot')
            with self.lock:self.read-=cap-len(b)
            return json.loads(b)
        except Exception:
            with self.lock:self.read-=cap
            raise

def town_presence(key,get,manifest_only=False):
    state,city=key;market=city+'-'+state.lower();root=market+'/'
    try:m=get(root+'manifest.json',100_000)
    except Exception:return (key,None)
    if m.get('schema_version')!=1 or m.get('market',{}).get('slug')!=market or m.get('market',{}).get('state')!=state:return (key,None)
    version=m.get('version','')
    if not re.fullmatch('[0-9a-f]{24}',version):return (key,None)
    brands=set(b for b in m.get('savings_brands',[]) if b in ALIASES)
    scanned=not manifest_only
    for category in (() if manifest_only else ('restaurants',)):
        pages=m.get('categories',{}).get(category,{}).get('pages',[])
        if not isinstance(pages,list) or len(pages)>50:scanned=False;continue
        for i,path in enumerate(pages,1):
            if path!=f'{version}/{category}/{i}.json':scanned=False;continue
            try:
                rows=get(root+path)
                if not isinstance(rows,list):scanned=False;continue
                for row in rows:
                    if not isinstance(row,dict) or not re.fullmatch(r'(node|way|relation)-[0-9]+',row.get('id','')):continue
                    brand=matched_brand(row.get('name'),category)
                    if brand:brands.add(brand)
            except Exception:scanned=False
    return key,{'brands':sorted(brands),'restaurantsComplete':scanned,'sourceFetchedAt':m.get('fetched_at'),'sourceVersion':version}

def build(towns,get,workers=5,manifest_only=False,offset=0,previous=None,now=None):
    now=now or dt.datetime.now(UTC)
    results={}
    # Retain only recently observed positive public snapshot evidence. A later
    # failed read does not turn an unverified town into a confirmed absence.
    for key,row in (previous or {}).get('towns',{}).items():
        try:
            state,slug=key.split('/',1)
            observed=dt.datetime.fromisoformat(row['observedAt'].replace('Z','+00:00'))
            if (state.upper(),slug) in towns and observed<=now<observed+dt.timedelta(days=14):
                results[key]=row
        except (KeyError,TypeError,ValueError):continue
    keys=sorted(towns)
    if keys:offset%=len(keys);keys=keys[offset:]+keys[:offset]
    with futures.ThreadPoolExecutor(max_workers=workers) as pool:
        for key,row in pool.map(lambda key:town_presence(key,get,manifest_only),keys):
            if row is not None:
                k=key[0].lower()+'/'+key[1];row['observedAt']=now.isoformat()
                # Compact manifests may omit newly added brand evidence. Retain
                # prior full-snapshot matches only when its immutable source version is identical.
                prior=results.get(k,{})
                if not row['restaurantsComplete'] and prior.get('sourceVersion')==row.get('sourceVersion') and prior.get('restaurantsComplete'):
                    row['brands']=sorted(set(row['brands'])|set(prior['brands']));row['restaurantsComplete']=True
                results[k]=row
    return {'schema':1,'checkedAt':now.isoformat(),'townCount':len(towns),'towns':results}

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--sitemap',required=True);p.add_argument('--output',required=True);p.add_argument('--max-bytes',type=int,default=15_000_000);p.add_argument('--offset',type=int,default=0);p.add_argument('--manifest-only',action='store_true');p.add_argument('--previous')
    a=p.parse_args();get=Bounded(min(a.max_bytes,20_000_000));result=build(towns_from_sitemap(a.sitemap),get,manifest_only=a.manifest_only,offset=a.offset,previous=json.loads(pathlib.Path(a.previous).read_text()) if a.previous else None)
    pathlib.Path(a.output).write_text(json.dumps(result,separators=(',',':'),sort_keys=True)+'\n')
    print(f"{len(result['towns'])}/{result['townCount']} manifests read; {sum(x['restaurantsComplete'] for x in result['towns'].values())} complete restaurant snapshots; {get.read} bytes")
