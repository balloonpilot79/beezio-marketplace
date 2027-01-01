"""Derive conditional chain hints only from an existing hash-verified local mirror.
No network, no database. Known store existence is NOT participating-offer proof.
"""
import argparse, hashlib, json, pathlib, re, datetime as dt
from local_offer_scout import slug, UTC
from coupon_chain_presence import matched_brand
def read_town(root,state,town,now):
    market=f'{town}-{state.lower()}'
    scope=root/market
    index=json.loads((scope/'index.json').read_text())
    if index.get('schema')!=1: raise ValueError('unknown index schema')
    refs=index['objects']; cache={}
    def get(path):
        if not path.startswith(market+'/'):raise ValueError('cross market')
        digest=refs[path]
        if not re.fullmatch('[a-f0-9]{64}',digest):raise ValueError('invalid digest')
        if digest not in cache:
            raw=(scope/(digest+'.json')).read_bytes()
            if hashlib.sha256(raw).hexdigest()!=digest:raise ValueError('mirror integrity check failed')
            cache[digest]=json.loads(raw)
        return json.loads(cache[digest][path])
    m=get(market+'/manifest.json')
    if m.get('schema_version')!=1 or m['market']['slug']!=market or m['market']['state']!=state:
        raise ValueError('wrong town manifest')
    version=m['version']
    if not re.fullmatch('[a-f0-9]{24}',version):raise ValueError('invalid source version')
    locations={}; complete=True
    for category in ('restaurants','retail','automotive','things-to-do'):
        pages=m.get('categories',{}).get(category,{}).get('pages',[])
        if not isinstance(pages,list) or len(pages)>50:raise ValueError('invalid page list')
        for i,path in enumerate(pages,1):
            if path!=f'{version}/{category}/{i}.json':raise ValueError('wrong version/category page')
            rows=get(market+'/'+path)
            if not isinstance(rows,list):raise ValueError('invalid page')
            for row in rows:
                if not isinstance(row,dict) or not re.fullmatch(r'(node|way|relation)-[0-9]+',row.get('id','')):continue
                address=row.get('address') or {}
                if address.get('region')!=state or slug(address.get('city') or '')!=town:continue
                brand=matched_brand(row.get('name'),category)
                if not brand:continue
                rec={'name':row['name'],'id':row['id'],'city':address['city'],'state':state}
                if address.get('line1'):rec['address']=address['line1']
                if rec not in locations.setdefault(brand,[]):locations[brand].append(rec)
    return {'brands':sorted(locations),'restaurantsComplete':complete,'sourceFetchedAt':m['fetched_at'],'sourceVersion':version,'observedAt':now.isoformat(),'locations':locations,'source':'existing public directory mirror; not redemption proof'}
def update(old,root,keys,now):
    result=json.loads(json.dumps(old))
    for state,town in keys:
        result['towns'][state.lower()+'/'+town]=read_town(root,state,town,now)
    result['checkedAt']=now.isoformat()
    return result
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--mirror',required=True,type=pathlib.Path);p.add_argument('--cache',required=True,type=pathlib.Path);p.add_argument('--town',required=True,action='append');a=p.parse_args()
    out=update(json.loads(a.cache.read_text()),a.mirror,[tuple(x.split('/',1)) for x in a.town],dt.datetime.now(UTC).replace(microsecond=0))
    a.cache.write_text(json.dumps(out,sort_keys=True,separators=(',',':'))+'\n')
