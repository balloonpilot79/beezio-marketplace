"""Opt-in capture and offline immutable mirror generations. No network of its own.
The existing publisher's verified writes/readbacks are observed only when the
caller explicitly supplies CaptureStorage. Do not wire to a live workflow yet.
"""
import argparse, hashlib, json, os, re, tempfile
from contextlib import contextmanager
from pathlib import Path
from pack_public_mirror import encode, pack, scope, MAX_OBJECT

MAX_TOTAL = 512 * 1024 * 1024
MAX_OBJECTS = 100_000
MARKET = re.compile(r'[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{2}')
GLOBAL = re.compile(r'site-index(?:-state-[a-z]{2})?|town-seo-nearby-[a-z]{2}|town-seo-sitemap|business-seo-sitemap(?:-[a-z]{2})?')

def digest(data): return hashlib.sha256(data).hexdigest()
def public_key(path):
    if not isinstance(path,str) or not path.startswith('v1/'): return None
    key=path[3:]
    try: scope(key)
    except ValueError: return None
    return key

def checked_bytes(data):
    if not isinstance(data,bytes) or len(data)>MAX_OBJECT: raise ValueError('Invalid/oversized public object')
    value=json.loads(data)
    if not isinstance(value,(dict,list)): raise ValueError('Invalid public object shape')
    return value

def verify_town(files,slug):
    if not MARKET.fullmatch(slug) or GLOBAL.fullmatch(slug): raise ValueError('Invalid town scope')
    manifest=checked_bytes(files[f'{slug}/manifest.json']); version=manifest.get('version','')
    if manifest.get('schema_version')!=1 or manifest.get('market',{}).get('slug')!=slug or not re.fullmatch('[a-f0-9]{24}',version):raise ValueError('Invalid market manifest')
    count=manifest.get('listing_count');seen=set();required=set();locations={}
    if not isinstance(count,int) or count<=0:raise ValueError('Empty/invalid market')
    for cat,group in manifest.get('categories',{}).items():
        rows=[]
        for i,relative in enumerate(group['pages'],1):
            if relative!=f'{version}/{cat}/{i}.json':raise ValueError('Invalid current page')
            path=f'{slug}/{relative}';required.add(path);page=checked_bytes(files[path])
            if not isinstance(page,list):raise ValueError('Invalid listing page')
            rows.extend(page)
            for row in page:
                if isinstance(row,dict) and isinstance(row.get("id"),str):locations.setdefault(row["id"],set()).add((cat,i))
        if len(rows)!=group['count']:raise ValueError('Category count mismatch')
        for row in rows:
            if not isinstance(row,dict) or not isinstance(row.get('id'),str):raise ValueError('Invalid public listing')
            seen.add(row['id'])
    if len(seen)!=count:raise ValueError('Town distinct listing count mismatch')
    prefix=f'{slug}/{version}/business-index';root=checked_bytes(files[prefix+'.json']);required.add(prefix+'.json')
    if root.get('slug')!=slug or root.get('version')!=version:raise ValueError('Wrong business locator version')
    locators={}
    def add_locator(entries):
        for ident,value in entries.items():
            if ident in locators or not isinstance(value,list) or len(value)!=3 or not isinstance(value[2],bool) or tuple(value[:2]) not in locations.get(ident,set()):raise ValueError("Invalid locator record")
            locators[ident]=value
    if root.get('schema')==2:
        n=root.get('buckets');
        if n not in (2,4,8,16,32,64,128):raise ValueError('Invalid locator shard count')
        for i in range(n):
            key=f'{prefix}-{i}.json';required.add(key);obj=checked_bytes(files[key]);
            if obj.get('schema')!=1 or obj.get('slug')!=slug or obj.get('version')!=version or not isinstance(obj.get('listings'),dict):raise ValueError('Wrong locator shard')
            add_locator(obj['listings'])
    elif root.get('schema')!=1 or not isinstance(root.get('listings'),dict):raise ValueError('Invalid business locator')
    else:add_locator(root['listings'])
    seo=f'town-seo-preview-{slug}/manifest.json';p=checked_bytes(files[seo]);required.add(seo)
    if p.get('schema')!=1 or p.get('slug')!=slug or not isinstance(p.get('rows'),list):raise ValueError('Invalid town SEO preview')
    required.add(f'{slug}/manifest.json')
    # Exact only current version: no old partial read batches in the receipt.
    for name in files:
        if scope(name)==slug and name not in required:raise ValueError('Unexpected town object')
    return {'version':version,'fetched_at':manifest['fetched_at'],'listing_count':count}

class CaptureStorage:
    """Wrap verified publisher transport; no added operations, private bytes never retained."""
    def __init__(self,storage,market=None):
        self.storage=storage;self.market=market;self.files={};self.written=set();self.failed=False
    def __getattr__(self,name):return getattr(self.storage,name)
    def _record(self,bucket,path,data,write):
        if bucket!='directory-public':return
        key=public_key(path)
        if key is None:return
        category=scope(key)
        # Town objects are captured only from verified writes, avoiding old
        # manifest/index reads. Global state/index reads already carried out by
        # the publisher can keep unchanged public metadata without new reads.
        if GLOBAL.fullmatch(category) or (write and category==self.market):
            try:checked_bytes(data);self.files[key]=data
            except (ValueError,TypeError):self.failed=True
            if write:self.written.add(key)
    def read(self,bucket,path,*,fresh=False):
        data=self.storage.read(bucket,path,fresh=fresh);self._record(bucket,path,data,False);return data
    def write(self,bucket,path,data,*,manifest=False):
        try:result=self.storage.write(bucket,path,data,manifest=manifest)
        except Exception:
            if bucket=="directory-public" and public_key(path) is not None:self.failed=True
            raise
        self._record(bucket,path,data,True);return result
    def receipt(self,destination,sequence):
        if self.failed:raise ValueError('Invalid captured public bytes; mirror held')
        if self.market:
            info=verify_town(self.files,self.market)
            mandatory={p for p in self.files if scope(p)==self.market}
            if not mandatory.issubset(self.written):raise ValueError('Town receipt lacks verified write evidence')
        else:
            if not self.files or not all(GLOBAL.fullmatch(scope(p)) for p in self.files):raise ValueError('Incomplete global receipt')
            info=None
        return seal(destination,self.files,sequence,market=self.market,info=info)

def capture_publish(publish,snapshot,storage,destination,sequence,**kwargs):
    """Explicit optional caller; publish keeps existing behavior, only receipt is held if incomplete.
    This helper is never invoked by the normal workflow by default.
    """
    market=snapshot[0]['slug'];capture=CaptureStorage(storage,market)
    publish(*snapshot,storage=capture,**kwargs)
    try:return capture.receipt(destination,sequence)
    except (OSError,ValueError,KeyError,TypeError) as error:
        return {'held':True,'reason':type(error).__name__,'market':market}

def capture_global(operation,storage,destination,sequence):
    capture=CaptureStorage(storage);operation(capture)
    return capture.receipt(destination,sequence)

def write_public(root,files):
    if len(files)>MAX_OBJECTS or sum(map(len,files.values()))>MAX_TOTAL:raise ValueError('Public snapshot inventory exceeds bounded size')
    for key,data in sorted(files.items()):
        scope(key);checked_bytes(data)
        out=root/key;out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(data)

def load_public(root):
    root=Path(root);result={};total=0
    if root.name!='v1' or root.parent.name!='public':raise ValueError('Expected trusted public/v1 export')
    for p in sorted(root.rglob('*')):
        if p.is_symlink():raise ValueError('Symlink in public input')
        if p.is_file():
            key=p.relative_to(root).as_posix();scope(key)
            if p.stat().st_size>MAX_OBJECT:raise ValueError('Public object too large')
            data=p.read_bytes();checked_bytes(data);result[key]=data;total+=len(data)
            if len(result)>MAX_OBJECTS or total>MAX_TOTAL:raise ValueError('Public inventory exceeds size budget')
    if not result:raise ValueError('No public objects')
    return result

def hashmap(files):return {k:{'sha256':digest(v),'bytes':len(v)} for k,v in sorted(files.items())}
@contextmanager
def new_output(destination):
    """Exclusive local generation/receipt name; no partial pointer or overwrite."""
    destination=Path(destination)
    lock=destination.with_name(destination.name+'.lock');lock.mkdir()
    try:
        if destination.exists():raise ValueError('Output already exists')
        with tempfile.TemporaryDirectory(dir=destination.parent) as temp:
            stage=Path(temp)/'complete';stage.mkdir();yield stage
            if destination.exists():raise ValueError('Output already exists')
            os.rename(stage,destination)
    finally:lock.rmdir()

def write_record(root,name,value):
    data=encode(value);(root/(name+'.json')).write_bytes(data)
    (root/(name+'.sha256')).write_text(digest(data)+'\n',encoding='ascii')

def seal(destination,files,sequence,market=None,info=None):
    if type(sequence)!=int or sequence<1:raise ValueError('Receipt sequence must be explicit positive integer')
    destination=Path(destination)
    with new_output(destination) as temp:
        write_public(temp/'public/v1',files)
        record={'schema':1,'sequence':sequence,'market':market,'info':info,'objects':hashmap(files)}
        write_record(temp,'receipt',record)
    return {'sequence':sequence,'market':market,'objects':len(files),'bytes':sum(map(len,files.values()))}

def read_sealed(path,kind):
    path=Path(path);raw=(path/(kind+'.json')).read_bytes();
    if digest(raw)!=(path/(kind+'.sha256')).read_text().strip():raise ValueError('Receipt/inventory metadata hash mismatch')
    meta=json.loads(raw);files=load_public(path/'public/v1')
    if meta.get('schema')!=1 or meta.get('objects')!=hashmap(files):raise ValueError('Receipt/inventory hash mismatch')
    return meta,files

def inventory_towns(files):
    groups={}
    for key,value in files.items():
        s=scope(key)
        if not GLOBAL.fullmatch(s):groups.setdefault(s,{})[key]=value
    return {s:verify_town(group,s) for s,group in groups.items()}

def generation(destination,files,sequence):
    destination=Path(destination)
    # Validate all town/shards before any atomic publication of local generation.
    towns=inventory_towns(files)
    with new_output(destination) as temp:
        write_public(temp/'public/v1',files)
        summary=pack(temp/'public/v1',temp/'mirror')
        record={'schema':1,'last_sequence':sequence,'towns':towns,'objects':hashmap(files),'mirror':summary}
        write_record(temp,'inventory',record)
    return {'towns':len(towns),'last_sequence':sequence,**summary}

def bootstrap(public_v1,destination,sequence=0):
    if type(sequence)!=int or sequence<0:raise ValueError('Invalid bootstrap sequence')
    return generation(destination,load_public(public_v1),sequence)

def merge(previous,receipts,destination):
    meta,files=read_sealed(previous,'inventory');last=meta['last_sequence'];towns=inventory_towns(files)
    for path in receipts:
        receipt,delta=read_sealed(path,'receipt');seq=receipt['sequence'];market=receipt['market']
        if type(seq)!=int or seq<=last:raise ValueError('Stale/duplicate receipt sequence')
        if market:
            info=verify_town(delta,market)
            if info!=receipt['info']:raise ValueError('Receipt version mismatch')
            prior=towns.get(market)
            if prior and info['fetched_at']<prior['fetched_at']:raise ValueError('Stale town snapshot; prior generation retained')
            if prior and info['fetched_at']==prior['fetched_at'] and info['version']!=prior['version']:raise ValueError('Conflicting snapshot for identical timestamp')
            files={k:v for k,v in files.items() if scope(k)!=market};towns[market]=info
            if any(scope(k)!=market and not GLOBAL.fullmatch(scope(k)) for k in delta):raise ValueError('Cross-town receipt forbidden')
        elif not all(GLOBAL.fullmatch(scope(k)) for k in delta):raise ValueError('Global receipt cannot change town objects')
        files.update(delta);last=seq
    return generation(destination,files,last)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);sub=parser.add_subparsers(dest='command',required=True)
    p=sub.add_parser('bootstrap');p.add_argument('--public-v1',type=Path,required=True);p.add_argument('--output',type=Path,required=True)
    p=sub.add_parser('merge');p.add_argument('--previous',type=Path,required=True);p.add_argument('--receipt',type=Path,action='append',required=True);p.add_argument('--output',type=Path,required=True)
    args=parser.parse_args();print(json.dumps(bootstrap(args.public_v1,args.output) if args.command=='bootstrap' else merge(args.previous,args.receipt,args.output),sort_keys=True))
