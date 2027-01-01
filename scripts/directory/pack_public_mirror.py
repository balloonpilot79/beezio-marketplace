"""Offline-only Pages mirror packer for already-public directory snapshots.
Input must be the trusted directory publisher's public/v1 export; no network,
credentials, upload or schedule. No private/source paths are accepted.
"""
import argparse, hashlib, json, re
from collections import defaultdict
from pathlib import Path

MAX_OBJECT = 100_000
MAX_SHARD = 256_000
MAX_FILES = 18_500  # reserve 1500 for the existing app and future static assets
MARKET = r'[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{2}'
CATEGORIES = r'restaurants|retail|services|automotive|vehicles|real-estate|things-to-do|lodging'
MUTABLE = re.compile(rf'(?:{MARKET}|site-index(?:-state-[a-z]{{2}})?|town-seo-preview-{MARKET}|town-seo-nearby-[a-z]{{2}}|town-seo-sitemap|business-seo-sitemap(?:-[a-z]{{2}})?)/manifest\.json')
GLOBAL_SCOPE = re.compile(r'site-index(?:-state-[a-z]{2})?|town-seo-nearby-[a-z]{2}|town-seo-sitemap|business-seo-sitemap(?:-[a-z]{2})?')
IMMUTABLE = re.compile(rf'{MARKET}/[a-f0-9]{{24}}/(?:(?:{CATEGORIES})/[1-9][0-9]{{0,3}}\.json|business-index(?:-[0-9]{{1,5}})?\.json)')
def encode(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()
def scope(path):
    if not (len(path) <= 180 and (MUTABLE.fullmatch(path) or IMMUTABLE.fullmatch(path))):
        raise ValueError(f'Not a public mirror path: {path}')
    first = path.split('/')[0]
    return first.removeprefix('town-seo-preview-')
def pack(source: Path, destination: Path, *, max_files=MAX_FILES):
    if source.name != 'v1' or source.parent.name != 'public':
        raise ValueError('Use an already-public publisher export ending in public/v1')
    if destination.exists():
        raise ValueError('Output must be new, never overwrite a release')
    objects = defaultdict(dict)
    for file in sorted(source.rglob('*')):
        if file.is_symlink(): raise ValueError('Symlinks not permitted')
        if not file.is_file(): continue
        name = file.relative_to(source).as_posix(); group = scope(name)
        data = file.read_bytes()
        if len(data) > MAX_OBJECT: raise ValueError('Public object too large')
        obj = json.loads(data)
        if not isinstance(obj, (dict, list)): raise ValueError('Public object not structured JSON')
        objects[group][name] = data.decode('utf-8')
    if not objects: raise ValueError('No public objects supplied')
    # Only current versions are copied; every manifest-listed page must exist.
    for group, paths in objects.items():
        town = paths.get(f'{group}/manifest.json')
        global_scope = bool(GLOBAL_SCOPE.fullmatch(group))
        versioned = [p for p in paths if IMMUTABLE.fullmatch(p)]
        if not town: raise ValueError('Missing market/coverage manifest')
        doc = json.loads(town)
        if global_scope:
            if versioned or not isinstance(doc,dict) or doc.get('schema') != (2 if group.startswith('business-seo-sitemap') else 1): raise ValueError('Invalid global public index')
            continue
        if not isinstance(doc,dict): raise ValueError('Invalid market manifest')
        seo=paths.get(f'town-seo-preview-{group}/manifest.json')
        if seo:
            sd=json.loads(seo)
            if not isinstance(sd,dict) or sd.get('schema')!=1 or sd.get('slug')!=group or not isinstance(sd.get('rows'),list): raise ValueError('Invalid town SEO preview')
        version = doc.get('version','')
        if doc.get('schema_version') != 1 or doc.get('market',{}).get('slug') != group or not re.fullmatch('[a-f0-9]{24}',version): raise ValueError('Invalid market manifest')
        expected=[]
        for category, cat in doc.get('categories',{}).items():
            if not re.fullmatch(CATEGORIES,category): raise ValueError('Invalid category')
            for i, page in enumerate(cat['pages'],1):
                if page != f'{version}/{category}/{i}.json': raise ValueError('Invalid versioned page')
                expected.append(f'{group}/{page}')
        if not set(expected).issubset(paths): raise ValueError('Incomplete market snapshot')
        for path in versioned:
            if path.split('/')[1] != version: raise ValueError('Old/mixed version; export current snapshot only')
            if '/business-index' not in path and path not in expected: raise ValueError('Unexpected current category page')
    # Content-addressed shards and per-scope indexes. Exact original text is
    # retained, so existing browser and SSR schemas are unchanged.
    files={}; coverage=[]
    for group, paths in sorted(objects.items()):
        # A global public scope is exactly one mutable manifest. Keep the
        # original UTF-8 bytes and their SHA in its single scope index.
        # Older schema-1 two-file scopes remain readable by the runtime.
        if GLOBAL_SCOPE.fullmatch(group):
            key=f'{group}/manifest.json'
            if set(paths)!={key}:raise ValueError('Unexpected global object')
            body=paths[key]
            index=encode({'schema':2,'objects':{key:{'sha256':hashlib.sha256(body.encode('utf-8')).hexdigest(),'body':body}}})
            if len(index)>MAX_SHARD:raise ValueError('Inline global index exceeds shard budget')
            files[f'{group}/index.json']=index;coverage.append(group)
            continue
        chunks=[]; current={}; lookup={}
        for path, data in sorted(paths.items()):
            candidate={**current,path:data}
            if len(encode(candidate)) > MAX_SHARD:
                if not current: raise ValueError('One object cannot fit within shard')
                chunks.append(current); current={path:data}
            else: current=candidate
        if current: chunks.append(current)
        for chunk in chunks:
            body=encode(chunk)
            if len(body)>MAX_SHARD: raise ValueError('One object cannot fit within shard')
            sha=hashlib.sha256(body).hexdigest(); files[f'{group}/{sha}.json']=body
            lookup.update({path:sha for path in chunk})
        index=encode({'schema':1,'objects':lookup})
        if len(index)>MAX_SHARD: raise ValueError('Scope index exceeds shard budget')
        files[f'{group}/index.json']=index; coverage.append(group)
    files['index.json']=encode({'schema':1,'scopes':coverage})
    if len(files)>max_files or len(files['index.json'])>MAX_SHARD: raise ValueError('Mirror asset budget exceeded')
    for relative, body in files.items():
        target=destination / relative;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(body)
    return {'scopes':len(coverage),'objects':sum(map(len,objects.values())),'files':len(files),'bytes':sum(map(len,files.values()))}
if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--public-v1',type=Path,required=True);parser.add_argument('--output',type=Path,required=True);args=parser.parse_args()
    print(json.dumps(pack(args.public_v1,args.output),sort_keys=True))
