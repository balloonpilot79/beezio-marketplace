"""Offline-only, metadata-bounded bootstrap of current public mirror exports.
No network, credentials, automatic publication, private buckets or quota changes.
"""
import argparse, json, re
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from incremental_public_mirror import (GLOBAL, MARKET, MAX_OBJECTS, MAX_TOTAL,
    checked_bytes, digest, generation, hashmap, load_public, new_output, read_sealed,
    verify_town, write_public, write_record)
from pack_public_mirror import MAX_OBJECT, MAX_SHARD, MAX_FILES, scope, encode

MAX_BATCH_CALLS=250
MAX_BATCH_BYTES=4*1024*1024
PLAN_MAX_AGE_HOURS=24
# One retained public object GET per file is the ceiling; HTTP/metadata overhead
# is additional, and official account usage must be checked before each batch.

def timestamp(value):
    dt=datetime.fromisoformat(value.replace('Z','+00:00'))
    if dt.tzinfo is None:raise ValueError('Missing UTC timestamp')
    return dt.astimezone(timezone.utc)

def make_plan(rows,as_of):
    timestamp(as_of);groups=defaultdict(lambda: {'files':0,'bytes':0,'folders':[]})
    seen=set()
    for row in rows:
        folder=row['scope'];files=int(row['files']);size=int(row['bytes'])
        if folder in seen or files<1 or size<1 or int(row['max_file'])>MAX_OBJECT or int(row['manifests'])!=1:
            raise ValueError('Invalid public metadata scope')
        seen.add(folder);group=scope(folder+'/manifest.json')
        if not (GLOBAL.fullmatch(group) or MARKET.fullmatch(group)):raise ValueError('Unknown folder')
        g=groups[group];g['files']+=files;g['bytes']+=size;g['folders'].append(folder)
    for s,g in groups.items():
        if not GLOBAL.fullmatch(s) and set(g['folders'])!={s,'town-seo-preview-'+s}:raise ValueError('Town or SEO manifest missing')
        if g['files']>MAX_BATCH_CALLS or g['bytes']>MAX_BATCH_BYTES:raise ValueError('Scope exceeds batch bound')
        g['folders'].sort()
    batches=[];total_files=sum(g['files'] for g in groups.values());total_bytes=sum(g['bytes'] for g in groups.values())
    if not groups or total_files>MAX_OBJECTS or total_bytes>MAX_TOTAL:raise ValueError('Metadata total exceeds bound')
    # Global index first; then deterministic state-local order, so a batch
    # can be inspected independently. Never split a town across batches.
    order=sorted(groups,key=lambda s:(not bool(GLOBAL.fullmatch(s)),s[-2:],s))
    batch={'scopes':[],'calls_upper':0,'bytes_upper':0}
    for s in order:
        g=groups[s]
        if batch['scopes'] and (batch['calls_upper']+g['files']>MAX_BATCH_CALLS or batch['bytes_upper']+g['bytes']>MAX_BATCH_BYTES):
            batches.append(batch);batch={'scopes':[],'calls_upper':0,'bytes_upper':0}
        batch['scopes'].append(s);batch['calls_upper']+=g['files'];batch['bytes_upper']+=g['bytes']
    if batch['scopes']:batches.append(batch)
    # JSON text may double when embedded as a JSON string. Greedy adjacent
    # shard pairs cannot both fit, yielding a conservative upper bound.
    mirror_bytes=0;asset_upper=1
    for g in groups.values():
        estimate=2*g['bytes']+200*g['files']+2
        mirror_bytes+=estimate+300*g['files']+100
        asset_upper+=1+max(1,(2*estimate+MAX_SHARD-1)//MAX_SHARD)
    if asset_upper>MAX_FILES:raise ValueError('Projected mirror asset cap exceeded')
    return {'schema':1,'as_of':as_of,'groups':dict(groups),'batches':batches,
            'towns':sum(not bool(GLOBAL.fullmatch(s)) for s in groups),
            'objects_upper':total_files,'payload_bytes_upper':total_bytes,
            'mirror_asset_upper':asset_upper,'mirror_bytes_estimate_upper':mirror_bytes}

def fresh_plan(plan,now):
    age=(timestamp(now)-timestamp(plan['as_of'])).total_seconds()/3600
    if plan.get('schema')!=1 or age<0 or age>PLAN_MAX_AGE_HOURS:raise ValueError('Metadata plan stale/invalid')

def required_roots(plan,index):
    """First-wave fixed public paths for an explicitly selected batch."""
    if type(index)!=int or not 0<=index<len(plan['batches']):raise ValueError('Invalid batch number')
    batch=plan['batches'][index]
    return sorted(folder+'/manifest.json' for s in batch['scopes'] for folder in plan['groups'][s]['folders'])

def required_town_children(root,slug):
    m=checked_bytes(root)
    version=m.get('version','')
    if m.get('schema_version')!=1 or m.get('market',{}).get('slug')!=slug or not re.fullmatch('[a-f0-9]{24}',version):
        raise ValueError('Invalid current manifest')
    paths=[]
    for cat,group in m.get('categories',{}).items():
        for i,key in enumerate(group['pages'],1):
            if key!=f'{version}/{cat}/{i}.json':raise ValueError('Invalid page reference')
            path=f'{slug}/{key}';scope(path);paths.append(path)
    path=f'{slug}/{version}/business-index.json';scope(path);paths.append(path)
    if len(paths)!=len(set(paths)):raise ValueError('Duplicate page reference')
    return sorted(paths)

def required_locator_children(data,slug,version):
    m=checked_bytes(data)
    if m.get('slug')!=slug or m.get('version')!=version:raise ValueError('Wrong locator root')
    if m.get('schema')==1:return []
    n=m.get('buckets')
    if m.get('schema')!=2 or n not in (2,4,8,16,32,64,128):raise ValueError('Invalid locator root')
    return [f'{slug}/{version}/business-index-{i}.json' for i in range(n)]

def check_batch(plan,index,files):
    required_roots(plan,index)
    expected=set(plan['batches'][index]['scopes']);groups=defaultdict(dict)
    for path,data in files.items():groups[scope(path)][path]=data
    if set(groups)!=expected:raise ValueError('Unexpected or missing batch scope')
    for s,objs in groups.items():
        meta=plan['groups'][s]
        if len(objs)>meta['files'] or sum(map(len,objs.values()))>meta['bytes']:raise ValueError('Scope exceeds observed metadata; replan')
        if GLOBAL.fullmatch(s):
            if set(objs)!={s+'/manifest.json'}:raise ValueError('Invalid global export')
            checked_bytes(objs[s+'/manifest.json'])
        else:verify_town(objs,s)
    return groups

def exact_metadata(rows,files):
    """Scope of the captured public GETs only. A stable before/after eTag
    and updated timestamp detects mutable manifest races; eTag is opaque,
    not assumed to be a cryptographic digest. Local bytes get SHA-256."""
    result={}
    for row in rows:
        if set(row)!={'name','size','etag','updated_at'}:raise ValueError('Unexpected metadata fields')
        name=row['name']
        if not name.startswith('v1/'):raise ValueError('Invalid public metadata path')
        path=name[3:];scope(path)
        if path in result or path not in files or int(row['size'])!=len(files[path]) or not row['etag']:
            raise ValueError('Public capture metadata mismatch')
        timestamp(row['updated_at'])
        result[path]=[int(row['size']),row['etag'],row['updated_at']]
    if set(result)!=set(files):raise ValueError('Missing captured object metadata')
    return result

def seal_batch(plan,index,source,output,verified_at,before,after):
    """Only after external operator rechecks public object versions/etags
    against metadata at capture. This timestamp is evidence declaration,
    not a network verification by this offline tool.
    """
    fresh_plan(plan,verified_at);files=load_public(source);check_batch(plan,index,files)
    evidence=exact_metadata(before,files)
    if evidence!=exact_metadata(after,files):raise ValueError('Source updated during capture; hold')
    with new_output(output) as stage:
        write_public(stage/'public/v1',files)
        write_record(stage,'receipt',{'schema':1,'plan_sha256':digest(encode(plan)),
            'batch':index,'verified_at':verified_at,'metadata_sha256':digest(encode(evidence)),'objects':hashmap(files)})
    return {'batch':index,'objects':len(files),'bytes':sum(map(len,files.values()))}

def complete(plan,receipts,output,verified_at):
    fresh_plan(plan,verified_at);files={};seen=set()
    for receipt in receipts:
        record,delta=read_sealed(receipt,'receipt');index=record['batch']
        fresh_plan(plan,record['verified_at'])
        if record['plan_sha256']!=digest(encode(plan)) or type(index)!=int or not 0<=index<len(plan['batches']) or index in seen:
            raise ValueError('Wrong/duplicate batch receipt')
        check_batch(plan,index,delta)
        if files.keys() & delta.keys():raise ValueError('Overlapping receipts')
        files.update(delta);seen.add(index)
    if seen!=set(range(len(plan['batches']))):raise ValueError('Incomplete bootstrap; no generation')
    # Index reconciliation: do not imply coverage that the source site index
    # does not actually contain. Any inconsistency holds the complete release.
    root=checked_bytes(files['site-index/manifest.json']);states=root.get('states')
    if root.get('schema')!=1 or not isinstance(states,dict):raise ValueError('Missing current site index')
    towns=set()
    for state,count in states.items():
        if not re.fullmatch('[A-Z]{2}',state):raise ValueError('Invalid state')
        data=checked_bytes(files[f'site-index-state-{state.lower()}/manifest.json'])
        rows=data.get('towns')
        if data.get('schema')!=1 or data.get('state')!=state or not isinstance(rows,list) or len(rows)!=count:
            raise ValueError('Site index mismatch')
        for city,label in rows:
            slug=f'{city}-{state.lower()}'
            if not MARKET.fullmatch(slug) or slug in towns:raise ValueError('Invalid/duplicate site index town')
            towns.add(slug)
    if towns!={s for s in plan['groups'] if not GLOBAL.fullmatch(s)}:
        raise ValueError('Indexed town inventory differs from manifest scope; reconcile before launch')
    return generation(output,files,0)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest='command',required=True)
    a=sub.add_parser('plan');a.add_argument('--metadata',type=Path,required=True);a.add_argument('--as-of',required=True)
    a=sub.add_parser('roots');a.add_argument('--plan',type=Path,required=True);a.add_argument('--batch',type=int,required=True)
    a=sub.add_parser('seal');a.add_argument('--plan',type=Path,required=True);a.add_argument('--batch',type=int,required=True);a.add_argument('--public-v1',type=Path,required=True);a.add_argument('--output',type=Path,required=True);a.add_argument('--verified-at',required=True);a.add_argument('--before',type=Path,required=True);a.add_argument('--after',type=Path,required=True)
    a=sub.add_parser('complete');a.add_argument('--plan',type=Path,required=True);a.add_argument('--receipt',type=Path,action='append',required=True);a.add_argument('--output',type=Path,required=True);a.add_argument('--verified-at',required=True)
    a=p.parse_args();plan=json.loads(a.plan.read_text()) if hasattr(a,'plan') else None
    if a.command=='plan':result=make_plan(json.loads(a.metadata.read_text()),a.as_of)
    elif a.command=='roots':result=required_roots(plan,a.batch)
    elif a.command=='seal':result=seal_batch(plan,a.batch,a.public_v1,a.output,a.verified_at,json.loads(a.before.read_text()),json.loads(a.after.read_text()))
    else:result=complete(plan,a.receipt,a.output,a.verified_at)
    print(json.dumps(result,sort_keys=True))
