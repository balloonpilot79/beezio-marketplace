"""Explicit one-batch public GET runner; not wired into any existing workflow.
No auth, secrets, redirects, retry, write APIs, private bucket or arbitrary origin.
A captured export is NOT a sealed receipt until external metadata revalidation.
"""
import argparse, http.client, json, os
from datetime import datetime, timezone
from pathlib import Path
from bootstrap_public_mirror import (check_batch, fresh_plan, required_roots,
    required_town_children, required_locator_children, MAX_BATCH_CALLS, MAX_BATCH_BYTES)
from incremental_public_mirror import (checked_bytes, digest, hashmap, new_output,
    write_public, write_record, GLOBAL)
from pack_public_mirror import MAX_OBJECT, scope, encode
HOST='jzciypbdqkuwrepbfipx.supabase.co'
PREFIX='/storage/v1/object/public/directory-public/v1/'

class OneBatch:
    def __init__(self,plan,index,metadata,transport=None):
        self.plan=plan;self.index=index;self.batch=plan['batches'][index]
        required_roots(plan,index)
        self.allowed={};self.files={};self.calls=0;self.size=0
        self.transport=transport or self.public_get
        self.connection=None
        for row in metadata:
            if set(row)!={'name','size','etag','updated_at'} or not row['name'].startswith('v1/'):raise ValueError('Bad public metadata')
            path=row['name'][3:];s=scope(path);size=int(row['size'])
            if path in self.allowed or s not in self.batch['scopes'] or not 0<size<=MAX_OBJECT or not row['etag']:raise ValueError('Unexpected metadata')
            self.allowed[path]=row
        if len(self.allowed)>self.batch['calls_upper'] or sum(int(r['size']) for r in self.allowed.values())>self.batch['bytes_upper']:
            raise ValueError('Metadata exceeds approved batch')
    def close(self):
        if self.connection:self.connection.close()
    def public_get(self,path,expected):
        if self.connection is None:self.connection=http.client.HTTPSConnection(HOST,timeout=15)
        self.connection.request('GET',PREFIX+path,headers={'Accept':'application/json','Accept-Encoding':'identity','User-Agent':'Beezio-public-mirror-review/1.0'})
        response=self.connection.getresponse()
        # http.client never follows redirects. No cookies or credentials sent.
        if response.status!=200:raise ValueError('Public GET HTTP '+str(response.status))
        if response.getheader('Content-Type','').split(';')[0].strip().lower()!='application/json':raise ValueError('Unexpected public content')
        length=response.getheader('Content-Length')
        if length is not None and int(length)!=expected:raise ValueError('Public object size changed')
        data=response.read(expected+1)
        if len(data)!=expected:raise ValueError('Public object body size changed')
        return data
    def get(self,path):
        if path in self.files:raise ValueError('Duplicate GET prohibited')
        row=self.allowed.get(path)
        if row is None:raise ValueError('Object not in approved metadata')
        expected=int(row['size'])
        if self.calls>=min(MAX_BATCH_CALLS,self.batch['calls_upper']) or self.size+expected>min(MAX_BATCH_BYTES,self.batch['bytes_upper']):
            raise ValueError('Approved batch limit reached')
        self.calls+=1
        data=self.transport(path,expected)
        if len(data)!=expected:raise ValueError('Public body size changed')
        checked_bytes(data);self.files[path]=data;self.size+=expected
        return data
    def run(self):
        try:
            for path in required_roots(self.plan,self.index):self.get(path)
            for market in self.batch['scopes']:
                if GLOBAL.fullmatch(market):continue
                manifest=self.files[market+'/manifest.json'];version=checked_bytes(manifest)['version']
                for path in required_town_children(manifest,market):self.get(path)
                for path in required_locator_children(self.files[f'{market}/{version}/business-index.json'],market,version):self.get(path)
            check_batch(self.plan,self.index,self.files)
            return self.files
        finally:self.close()

def capture(plan,index,before,output,expected_plan_sha,approved,now,transport=None):
    if approved!='APPROVED_PUBLIC_GET_BATCH' or expected_plan_sha!=digest(encode(plan)):
        raise ValueError('Explicit exact plan approval required')
    fresh_plan(plan,now);runner=OneBatch(plan,index,before,transport)
    files=runner.run()
    with new_output(output) as stage:
        write_public(stage/'public/v1',files)
        write_record(stage,'capture',{'schema':1,'plan_sha256':expected_plan_sha,'batch':index,
            'captured_at':now,'calls':runner.calls,'bytes':runner.size,'objects':hashmap(files)})
        selected=[runner.allowed[k] for k in sorted(files)]
        (stage/'before.json').write_bytes(encode(selected))
    return {'batch':index,'calls':runner.calls,'bytes':runner.size,'unsealed':True}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--plan',type=Path,required=True)
    p.add_argument('--before',type=Path,required=True);p.add_argument('--batch',type=int,required=True)
    p.add_argument('--output',type=Path,required=True);p.add_argument('--plan-sha256',required=True)
    p.add_argument('--approval',required=True);a=p.parse_args()
    print(json.dumps(capture(json.loads(a.plan.read_text()),a.batch,json.loads(a.before.read_text()),
        a.output,a.plan_sha256,a.approval,datetime.now(timezone.utc).isoformat()),sort_keys=True))
