"""Verify every byte of a trusted, already sealed static mirror for release.
No fetches, database, repair, publication or modification. Retain real SEO readiness.
"""
import argparse, hashlib, json, re
from pathlib import Path
from pack_public_mirror import MAX_FILES,MAX_SHARD,GLOBAL_SCOPE,scope
from incremental_public_mirror import verify_town,checked_bytes
SHA=re.compile('[a-f0-9]{64}')
STATE=re.compile('[A-Z]{2}')
TOWN=re.compile('[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{2}')
def digest(raw):return hashlib.sha256(raw).hexdigest()
def require(condition,message):
 if not condition:raise ValueError(message)
def verify(root,expected_towns,expected_sha=None):
 root=Path(root)
 require(root.is_dir() and not root.is_symlink(),'Missing or symlinked mirror')
 files={};total=0
 for p in root.rglob('*'):
  require(not p.is_symlink(),'Symlink in mirror')
  if not p.is_file():continue
  key=p.relative_to(root).as_posix();size=p.stat().st_size;total+=size
  require(0<size<=MAX_SHARD and len(files)<MAX_FILES and total<=512*1024*1024,'Invalid mirror asset budget')
  files[key]=p.read_bytes()
 fingerprint=digest('\n'.join(k+' '+digest(v) for k,v in sorted(files.items())).encode())
 if expected_sha is not None:require(bool(SHA.fullmatch(expected_sha)) and fingerprint==expected_sha,'Mirror generation digest mismatch')
 catalog=json.loads(files['index.json']);scopes=catalog.get('scopes')
 require(catalog.get('schema')==1 and isinstance(scopes,list) and len(scopes)==len(set(scopes)) and all(isinstance(s,str) and (GLOBAL_SCOPE.fullmatch(s) or TOWN.fullmatch(s)) for s in scopes),'Invalid scope catalog')
 town_scopes={x for x in scopes if not GLOBAL_SCOPE.fullmatch(x)}
 require(len(town_scopes)==expected_towns and expected_towns>0,'Incomplete expected town mirror')
 seen={'index.json'};global_docs={};versions={};listing_count=0
 for s in scopes:
  index_path=s+'/index.json';idx=json.loads(files[index_path]);seen.add(index_path)
  objects=idx.get('objects');require(isinstance(objects,dict) and bool(objects),'Empty scope index')
  content={}
  if idx.get('schema')==2:
   key=s+'/manifest.json';require(GLOBAL_SCOPE.fullmatch(s) and set(objects)=={key},'Non-global singleton')
   row=objects[key];require(isinstance(row,dict) and set(row)=={'body','sha256'} and isinstance(row['body'],str) and isinstance(row['sha256'],str),'Invalid inline index')
   body=row['body'].encode();require(digest(body)==row['sha256'],'Inline index SHA mismatch')
   content[key]=body
  elif idx.get('schema')==1:
   shards={}
   for key,h in objects.items():
    require(scope(key)==s and isinstance(h,str) and SHA.fullmatch(h),'Cross-scope or invalid shard entry')
    if h not in shards:
     shard_path=s+'/'+h+'.json';raw=files[shard_path];require(digest(raw)==h,'Mirror shard SHA mismatch');seen.add(shard_path)
     shard=json.loads(raw);require(isinstance(shard,dict),'Invalid shard object');shards[h]=shard
    text=shards[h].get(key);require(isinstance(text,str),'Missing referenced object')
    content[key]=text.encode()
   for h,shard in shards.items():require(set(shard)=={k for k,v in objects.items() if v==h},'Unreferenced or cross-scope shard payload')
  else:raise ValueError('Unknown scope schema')
  for key,b in content.items():require(scope(key)==s,'Cross-scope object');checked_bytes(b)
  if GLOBAL_SCOPE.fullmatch(s):
   key=s+'/manifest.json';require(set(content)=={key},'Invalid global index');global_docs[s]=json.loads(content[key])
   require(global_docs[s].get('schema')==(2 if s.startswith('business-seo-sitemap') else 1),'Unexpected global schema')
  else:
   info=verify_town(content,s);versions[s]=info['version'];listing_count+=info['listing_count']
 require(seen==set(files),'Unrecognized mirror file')
 root_index=global_docs['site-index']; states=root_index.get('states');require(isinstance(states,dict) and bool(states),'Missing site-index states')
 indexed=set()
 for st,n in states.items():
  require(STATE.fullmatch(st) and type(n)==int and n>0,'Invalid site-index count')
  state_doc=global_docs['site-index-state-'+st.lower()]; rows=state_doc.get('towns')
  require(state_doc.get('state')==st and isinstance(rows,list) and len(rows)==n,'Incomplete site-index state')
  for row in rows:
   require(isinstance(row,list) and len(row)>=2 and isinstance(row[0],str) and isinstance(row[1],str),'Invalid state town row')
   key=row[0]+'-'+st.lower();require(key in town_scopes and key not in indexed,'State index references unavailable or duplicated town');indexed.add(key)
 require(indexed==town_scopes,'Missing mirrored site-index town')
 processed=global_docs['town-seo-sitemap'].get('processed')
 require(isinstance(processed,dict) and set(processed)==town_scopes and all(type(v)==int and v in (0,1) for v in processed.values()),'Invalid town readiness catalog')
 business=global_docs['business-seo-sitemap'].get('states');require(isinstance(business,dict),'Missing business readiness catalog')
 indexed_business=set()
 for st,n in business.items():
  require(st in states and type(n)==int and n>0,'Invalid business state count')
  z=global_docs['business-seo-sitemap-'+st.lower()].get('towns');require(isinstance(z,dict) and len(z)==n,'Invalid business state sitemap')
  for k,v in z.items():
   require(k in town_scopes and k.endswith('-'+st.lower()) and k not in indexed_business and versions[k]==v,'Business sitemap stale/missing town version')
   indexed_business.add(k)
 return {'schema':1,'mirrorSha256':fingerprint,'townScopes':len(town_scopes),'siteIndexTowns':len(indexed),'townSeoReady':sum(processed.values()),'townSeoNotReady':len(processed)-sum(processed.values()),'businessSeoTowns':len(indexed_business),'publicListingCount':listing_count,'globalScopes':len(global_docs),'files':len(files),'bytes':sum(map(len,files.values()))}
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--mirror',type=Path,required=True);p.add_argument('--expected-towns',type=int,required=True);p.add_argument('--expected-sha256');a=p.parse_args();print(json.dumps(verify(a.mirror,a.expected_towns,a.expected_sha256),sort_keys=True))
