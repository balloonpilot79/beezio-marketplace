"""Offline continuation plan and exact verified-receipt resume gate.
No network calls, workflow dispatches, private data, or automatic release.
"""
import argparse,json
from pathlib import Path
from bootstrap_public_mirror import fresh_plan,check_batch,exact_metadata,timestamp,required_roots,MAX_BATCH_CALLS,MAX_BATCH_BYTES
from incremental_public_mirror import (GLOBAL,MARKET,digest,hashmap,read_sealed,
    inventory_towns,generation,write_record,new_output)
from pack_public_mirror import scope,encode

def remaining_plan(full,baseline):
    """Freeze precisely the original indexed scope. Existing retained scopes
    are skipped; no widened budgets/auto-renewal when the plan gets stale."""
    inv,files=read_sealed(baseline,'inventory')
    retained={scope(k) for k in files}
    if not retained or not retained<=set(full['groups']):raise ValueError('Retained scope outside approved plan')
    if inventory_towns(files)!=inv['towns']:raise ValueError('Prior inventory town count changed')
    groups={k:v for k,v in full['groups'].items() if k not in retained};batches=[];original=[]
    for i,b in enumerate(full['batches']):
        s=[x for x in b['scopes'] if x in groups]
        if not s:continue
        n=sum(groups[x]['files'] for x in s);size=sum(groups[x]['bytes'] for x in s)
        if n>MAX_BATCH_CALLS or size>MAX_BATCH_BYTES:raise ValueError('Batch exceeds bound')
        batches.append({'scopes':s,'calls_upper':n,'bytes_upper':size});original.append(i)
    if set(x for b in batches for x in b['scopes'])!=set(groups):raise ValueError('Missing remaining scope')
    return {'schema':1,'as_of':full['as_of'],'groups':groups,'batches':batches,
        'towns':sum(not bool(GLOBAL.fullmatch(s)) for s in groups),
        'objects_upper':sum(g['files'] for g in groups.values()),
        'payload_bytes_upper':sum(g['bytes'] for g in groups.values()),
        'original_plan_sha256':digest(encode(full)),
        'retained_inventory_sha256':digest((Path(baseline)/'inventory.json').read_bytes()),
        'original_batch_indices':original,'retained_scopes':sorted(retained),
        'expected_scopes':sorted(full['groups'])}

def stage_status(plan,baseline,receipts,now):
    fresh_plan(plan,now)
    inv,files=read_sealed(baseline,'inventory')
    if digest((Path(baseline)/'inventory.json').read_bytes())!=plan['retained_inventory_sha256']:raise ValueError('Prior inventory changed')
    seen=set();calls=0;size=0;receipt_hashes={}
    for p in receipts:
        rec,delta=read_sealed(p,'receipt');i=rec['batch']
        if rec['plan_sha256']!=digest(encode(plan)) or type(i)!=int or not 0<=i<len(plan['batches']) or i in seen:
            raise ValueError('Wrong or duplicate continuation receipt')
        fresh_plan(plan,rec['verified_at']);check_batch(plan,i,delta)
        if files.keys()&delta.keys():raise ValueError('Overlapping scope: prior inventory kept')
        files.update(delta);seen.add(i);receipt_hashes[i]=digest((Path(p)/'receipt.json').read_bytes());calls+=len(delta);size+=sum(map(len,delta.values()))
    if seen!=set(range(len(seen))):raise ValueError('Out-of-order batch receipts; stop')
    if calls>plan['objects_upper'] or size>plan['payload_bytes_upper']:raise ValueError('Overall approved budget exceeded')
    return files, {'plan_sha256':digest(encode(plan)),'receipt_sha256':[receipt_hashes[i] for i in sorted(seen)],'sealed_batches':len(seen),'next_batch':len(seen) if len(seen)<len(plan['batches']) else None,
        'captured_calls':calls,'captured_payload_bytes':size,
        'remaining_calls_upper':sum(b['calls_upper'] for b in plan['batches'][len(seen):]),
        'remaining_payload_upper':sum(b['bytes_upper'] for b in plan['batches'][len(seen):])}

def reserve_attempt(plan,baseline,receipts,now,attempts):
    # Local operator guard: once reserved, an uncertain/failed dispatch is
    # never retried implicitly. Preserve the directory until receipt sealed.
    _,status=stage_status(plan,baseline,receipts,now);i=status['next_batch']
    if i is None:raise ValueError('All approved batches sealed')
    attempts=Path(attempts)
    if not attempts.is_dir():raise ValueError('Attempt ledger root unavailable')
    if any((attempts/f'batch-{j:02d}').exists() for j in range(i,len(plan['batches']))):
        raise ValueError('Attempt already reserved or uncertain; stop; do not reread')
    destination=attempts/f'batch-{i:02d}'
    with new_output(destination) as stage:
        write_record(stage,'attempt',{'schema':1,'plan_sha256':status['plan_sha256'],
            'batch':i,'reserved_at':now,'calls_upper':plan['batches'][i]['calls_upper'],
            'bytes_upper':plan['batches'][i]['bytes_upper'],'prior_receipts':status['receipt_sha256']})
    status['attempt_sha256']=digest((destination/'attempt.json').read_bytes())
    return status

def validate_batch_metadata(plan,index,rows):
    roots=set(required_roots(plan,index));groups=plan['batches'][index]['scopes']
    totals={s:[0,0] for s in groups};paths=set()
    for row in rows:
        if set(row)!={'name','size','etag','updated_at'} or not row['name'].startswith('v1/') or not row['etag']:
            raise ValueError('Invalid current public metadata')
        path=row['name'][3:];s=scope(path);size=int(row['size'])
        if path in paths or s not in totals or not 0<size<=100_000:raise ValueError('Unexpected current scope/path')
        timestamp(row['updated_at']);paths.add(path);totals[s][0]+=1;totals[s][1]+=size
    if not roots<=paths or any(totals[s]!=[plan['groups'][s]['files'],plan['groups'][s]['bytes']] for s in groups):
        raise ValueError('Approved scope/count/size drift; hold before GET')
    return {'objects':len(paths),'bytes':sum(n[1] for n in totals.values())}

def final_generation(plan,baseline,receipts,now,output,verified_metadata,final_metadata):
    files,status=stage_status(plan,baseline,receipts,now)
    if status['next_batch'] is not None:raise ValueError('Not all approved batches sealed')
    # Caller provides the exact per-object stable evidence at capture,
    # including independently verified retained pilot metadata (no guessing
    # ETag from a local digest). Compare to current read-only object metadata.
    prior=exact_metadata(verified_metadata,files);current=exact_metadata(final_metadata,files)
    if prior!=current:raise ValueError('Source drift; hold previous release and request scoped refresh')
    # Bind each new receipt to its captured metadata SHA, not merely a
    # caller-provided before/after pair. Retained evidence is independently
    # checked before dispatch using the original capture metadata or the
    # conservative pilot capture-time check described in the operating review.
    for p in receipts:
        rec,delta=read_sealed(p,'receipt')
        evidence=exact_metadata([r for r in verified_metadata if r['name'][3:] in delta],delta)
        if rec['metadata_sha256']!=digest(encode(evidence)):
            raise ValueError('Receipt metadata proof changed')
    if {scope(k) for k in files}!=set(plan['expected_scopes']):raise ValueError('Unexpected scope set')
    towns=set(inventory_towns(files));root=json.loads(files['site-index/manifest.json']);states=root.get('states')
    if root.get('schema')!=1 or not isinstance(states,dict):raise ValueError('Missing current index')
    indexed=set()
    for state,count in states.items():
        doc=json.loads(files[f'site-index-state-{state.lower()}/manifest.json'])
        if doc.get('schema')!=1 or doc.get('state')!=state or not isinstance(doc.get('towns'),list) or len(doc['towns'])!=count:
            raise ValueError('State index mismatch')
        for city,label in doc['towns']:
            slug=f'{city}-{state.lower()}'
            if not MARKET.fullmatch(slug) or slug in indexed:raise ValueError('Duplicate/invalid state row')
            indexed.add(slug)
    if indexed!=towns:raise ValueError('Index scope drift; do not silently add or drop towns')
    return generation(output,files,0)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);s=p.add_subparsers(dest='command',required=True)
    a=s.add_parser('plan');a.add_argument('--full',type=Path,required=True);a.add_argument('--baseline',type=Path,required=True)
    a=s.add_parser('status');a.add_argument('--plan',type=Path,required=True);a.add_argument('--baseline',type=Path,required=True);a.add_argument('--receipt',type=Path,action='append',default=[]);a.add_argument('--now',required=True)
    a=s.add_parser('reserve');a.add_argument('--plan',type=Path,required=True);a.add_argument('--baseline',type=Path,required=True);a.add_argument('--receipt',type=Path,action='append',default=[]);a.add_argument('--now',required=True);a.add_argument('--attempts',type=Path,required=True)
    a=s.add_parser('complete');a.add_argument('--plan',type=Path,required=True);a.add_argument('--baseline',type=Path,required=True);a.add_argument('--receipt',type=Path,action='append',required=True);a.add_argument('--now',required=True);a.add_argument('--output',type=Path,required=True);a.add_argument('--verified-metadata',type=Path,required=True);a.add_argument('--final-metadata',type=Path,required=True)
    a=p.parse_args()
    if a.command=='plan':result=remaining_plan(json.loads(a.full.read_text()),a.baseline)
    elif a.command=='status':_,result=stage_status(json.loads(a.plan.read_text()),a.baseline,a.receipt,a.now)
    elif a.command=='reserve':result=reserve_attempt(json.loads(a.plan.read_text()),a.baseline,a.receipt,a.now,a.attempts)
    else:result=final_generation(json.loads(a.plan.read_text()),a.baseline,a.receipt,a.now,a.output,json.loads(a.verified_metadata.read_text()),json.loads(a.final_metadata.read_text()))
    print(json.dumps(result,sort_keys=True))
