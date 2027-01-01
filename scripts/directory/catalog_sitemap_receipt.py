"""Offline, exact public URL extraction only. Never accesses a database or network."""
import argparse,datetime as dt,hashlib,json,re,xml.etree.ElementTree as ET
from pathlib import Path
ORIGIN='https://beezio.co'
STORE=re.compile(r'/store/[a-z0-9][a-z0-9-]{0,99}')
PRODUCT=re.compile(r'/product/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}')
TEST_PRODUCT='/product/721f1a14-645b-4aee-97b2-ec9ae780eeca'
MAX=5*1024*1024
SOURCE='https://beezio.co/sitemap.xml'
def iso(date):return date.astimezone(dt.timezone.utc).isoformat().replace('+00:00','Z')
def timestamp(value):
 d=dt.datetime.fromisoformat(value.replace('Z','+00:00'))
 if d.tzinfo is None:raise ValueError('Explicit UTC time required')
 return d
def digest(raw):return hashlib.sha256(raw).hexdigest()
def extract(raw,verified_at,now=None):
 if not 0<len(raw)<=MAX or b'<!DOCTYPE' in raw.upper() or b'<!ENTITY' in raw.upper():raise ValueError('Unsafe or oversized XML')
 now=now or dt.datetime.now(dt.timezone.utc);review=timestamp(verified_at)
 if not dt.timedelta(0)<=now-review<dt.timedelta(days=7):raise ValueError('Future or stale capture')
 root=ET.fromstring(raw);ns='{http://www.sitemaps.org/schemas/sitemap/0.9}'
 if root.tag!=ns+'urlset' or len(root)>50000:raise ValueError('Expected successful public sitemap URL set')
 paths=set();towns=0
 for elm in root:
  loc=elm.find(ns+'loc');url=loc.text if loc is not None else None
  if not isinstance(url,str) or not url.startswith(ORIGIN+'/'):raise ValueError('Unexpected noncanonical URL')
  path=url[len(ORIGIN):]
  if path.startswith('/directory/'):towns+=1
  if path.startswith(('/store/','/product/')):
   if not (STORE.fullmatch(path) or PRODUCT.fullmatch(path)) or path.lower()==TEST_PRODUCT:raise ValueError('Invalid public catalog route')
   paths.add(path)
 if not towns:raise ValueError('Capture is not prior complete combined sitemap output')
 return {'schema':1,'source':SOURCE,'sourceSha256':digest(raw),'verifiedAt':iso(review),'expiresAt':iso(review+dt.timedelta(days=7)),'paths':sorted(paths)}
def validate(raw,expected_sha,now=None):
 if not 0<len(raw)<=MAX or digest(raw)!=expected_sha:raise ValueError('Catalog receipt digest mismatch')
 data=json.loads(raw);now=now or dt.datetime.now(dt.timezone.utc)
 if set(data)!={'schema','source','sourceSha256','verifiedAt','expiresAt','paths'} or data['schema']!=1 or data['source']!=SOURCE or not re.fullmatch('[a-f0-9]{64}',data['sourceSha256']):raise ValueError('Invalid receipt provenance')
 review=timestamp(data['verifiedAt']);expiry=timestamp(data['expiresAt'])
 if not review<=now<expiry or expiry-review!=dt.timedelta(days=7):raise ValueError('Stale or invalid catalog capture window')
 paths=data['paths']
 if not isinstance(paths,list) or len(paths)>50000 or paths!=sorted(set(paths)) or any(not (STORE.fullmatch(x) or PRODUCT.fullmatch(x)) or x.lower()==TEST_PRODUCT for x in paths):raise ValueError('Invalid catalog paths')
 return data
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--xml',type=Path);p.add_argument('--verified-at');p.add_argument('--out',type=Path);p.add_argument('--receipt',type=Path);p.add_argument('--expected-sha256');a=p.parse_args()
 if a.xml and a.verified_at and a.out and not a.receipt:
  if a.xml.stat().st_size>MAX:raise ValueError('Oversized XML')
  data=extract(a.xml.read_bytes(),a.verified_at);raw=(json.dumps(data,sort_keys=True,separators=(',',':'))+'\n').encode();a.out.write_bytes(raw);print(json.dumps({'sha256':digest(raw),'stores':sum(x.startswith('/store/') for x in data['paths']),'products':sum(x.startswith('/product/') for x in data['paths']),'expiresAt':data['expiresAt']}))
 elif a.receipt and a.expected_sha256 and not a.xml:
  if a.receipt.stat().st_size>MAX:raise ValueError('Oversized receipt')
  data=validate(a.receipt.read_bytes(),a.expected_sha256);print(json.dumps({'sha256':a.expected_sha256,'paths':len(data['paths']),'expiresAt':data['expiresAt']},sort_keys=True))
 else:p.error('Select capture extraction or exact receipt validation')
