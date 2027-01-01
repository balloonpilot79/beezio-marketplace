#!/usr/bin/env python3
"""Read-only official-offer discovery. Outputs private candidates; never publishes."""
import argparse, datetime as dt, hashlib, json, re, pathlib, time, xml.etree.ElementTree as ET
import urllib.request as ur, urllib.parse as up, urllib.robotparser as rp
from html.parser import HTMLParser
from zoneinfo import ZoneInfo
UTC=dt.timezone.utc
UA='BeezioOfferScout/1.0 (+https://beezio.co/)'
MAX=2_000_000
STATES=set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split())

def slug(x): return re.sub(r'[^a-z0-9]+','-',x.casefold()).strip('-')
def when(s):
    if not isinstance(s,str) or not re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d)',s): raise ValueError('explicit timestamp with timezone required')
    return dt.datetime.fromisoformat(s.replace('Z','+00:00'))
def safe_url(url):
    p=up.urlsplit(url)
    if p.scheme!='https' or not p.hostname or p.username or p.password or p.port or '.' not in p.hostname or p.hostname.endswith(('.local','.internal','.localhost')) or not re.search(r'[a-zA-Z]',p.hostname): raise ValueError('not public HTTPS')
    return p

def towns_from_sitemap(path):
    result={}
    for el in ET.parse(path).iter():
        if el.tag.split('}')[-1]!='loc' or not el.text: continue
        p=up.urlsplit(el.text); parts=p.path.strip('/').split('/')
        if p.hostname=='beezio.co' and len(parts)==3 and parts[0]=='directory' and parts[1].upper() in STATES and re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*',parts[2]): result[(parts[1].upper(),parts[2])]=el.text
    return result

class LD(HTMLParser):
    def __init__(self): super().__init__(); self.current=None; self.scripts=[]
    def handle_starttag(self,tag,attrs):
        if tag=='script' and dict(attrs).get('type','').lower()=='application/ld+json': self.current=[]
    def handle_data(self,data):
        if self.current is not None:self.current.append(data)
    def handle_endtag(self,tag):
        if tag=='script' and self.current is not None:
            try:self.scripts.append(json.loads(''.join(self.current)))
            except (ValueError,TypeError):pass
            self.current=None

def nodes(obj):
    if isinstance(obj,dict):
        yield obj
        for v in obj.values():yield from nodes(v)
    elif isinstance(obj,list):
        for v in obj:yield from nodes(v)

def short(x,maxlen):
    if not isinstance(x,str): raise ValueError('missing text')
    x=' '.join(x.split())
    if not x or len(x)>maxlen or re.search(r'[<>\x00-\x1f]',x):raise ValueError('invalid text')
    return x

def extract(html,source,now):
    result=[]; held=[]; p=LD();p.feed(html)
    for row in nodes(p.scripts):
        type_=row.get('@type',[]); type_=[type_] if isinstance(type_,str) else type_
        if not isinstance(type_,list) or 'Offer' not in type_:continue
        try:
            start=when(row.get('validFrom'));end=when(row.get('validThrough'))
            if start>=end or end<=now: raise ValueError('expired or invalid date window')
            merchant=short(source['merchant'],120); title=short(row.get('name'),140); city=short(source['city'],100); state=source['state']; tz=source['timezone']; ZoneInfo(tz)
            # Do not infer which merchant, geographic location, discount, inventory or restrictions apply.
            seller=row.get('seller',{}); seller_name=seller.get('name') if isinstance(seller,dict) else None
            if seller_name and slug(seller_name)!=slug(merchant): raise ValueError('seller mismatch')
            price=str(row.get('price','')); currency=row.get('priceCurrency')
            if currency!='USD' or not re.fullmatch(r'\d+(?:\.\d{1,2})?',price):raise ValueError('explicit USD price absent')
            ident=hashlib.sha256(f'{state}|{city}|{merchant}|{title}|{start.isoformat()}|{end.isoformat()}'.encode()).hexdigest()[:20]
            result.append({'id':'scout-'+ident,'city':city,'state':state,'merchant':merchant,'title':title,'description':'See the official offer for terms, availability and redemption details.','priceLabel':'$'+price,'startsAt':start.isoformat(timespec='seconds'),'endsAt':end.isoformat(timespec='seconds'),'timezone':tz,'sourceUrl':source['url'],'verifiedAt':now.isoformat(timespec='seconds'),'reviewStatus':'needs-human-review','reviewReason':'Confirm local redemption, actual deal (not ordinary price), terms, dates and image rights; no paid placement or ownership implied.'})
        except (ValueError,KeyError,TypeError) as e:held.append(str(e))
    return result,held

class VisibleText(HTMLParser):
    def __init__(self):super().__init__();self.parts=[];self.hidden=0
    def handle_starttag(self,tag,attrs):
        if tag in ('script','style'):self.hidden+=1
    def handle_endtag(self,tag):
        if tag in ('script','style'):self.hidden=max(0,self.hidden-1)
    def handle_data(self,data):
        if not self.hidden:self.parts.append(data)

def dated_local_adapter(html,source,now):
    """Fail closed if the exact verified merchant/source facts change."""
    if source.get('adapter') in ('reviewed-tourism-v1','reviewed-publix-v1','reviewed-attraction-v1'):
        parser=VisibleText();parser.feed(html);content=' '.join(' '.join(parser.parts).split()).casefold()
        evidence=source.get('evidenceTerms',[])
        offer=source.get('reviewCandidate',{})
        # The dated source facts, exact town and exact URL must match the reviewed registry.
        # Do not blindly renew a coupon, even when the source changes its date.
        if not evidence or len(evidence)<3 or not all(isinstance(term,str) and term.casefold() in content for term in evidence):
            return [],['reviewed source facts changed or missing; recheck offer']
        if any(offer.get(k)!=source.get(k) for k in ('city','state','merchant','timezone')) or offer.get('sourceUrl')!=source['url']:
            return [],['adapter source/location mismatch']
        try:
            start,end=when(offer['startsAt']),when(offer['endsAt'])
            if not start<end or (offer.get('expiryKind')!='review' and now>=end):raise ValueError('expired or invalid offer')
            if offer.get('expiryKind')=='review':
                # This is a verification deadline, never a merchant expiry; move only after evidence terms matched.
                offer={**offer,'endsAt':(now+dt.timedelta(days=14)).isoformat(timespec='seconds')}
        except (KeyError,ValueError,TypeError) as e:return [],[str(e)]
        # Exact re-check of previously documented factual terms, still a candidate only.
        return [{**offer,'verifiedAt':now.isoformat(timespec='seconds'),'reviewStatus':'needs-human-review','reviewReason':'Official source rechecked; confirm remaining redemption conditions, rights and publication approval.'}],[]
    if source.get('adapter')!='crabby-joe-belly-buster-v1':return [],[]
    if source['url']!='https://www.crabbyjoesdaytona.com/happenings/the-belly-buster-special-is-back' or source['state']!='FL' or slug(source['city'])!='daytona-beach':return [],['adapter source/location mismatch']
    parser=VisibleText();parser.feed(html);content=' '.join(' '.join(parser.parts).split())
    pattern=r'From November 1, 2026, through January 31, 2027\s*,\s*Crabby Joe[’\']s is serving up the Belly Buster Special: three courses for just \$25'
    if not re.search(pattern,content,re.I) or '3701 South Atlantic Avenue Daytona Beach, FL' not in content:return [],['explicit reviewed deal facts changed; recheck source']
    start=when('2026-11-01T00:00:00-04:00');end=when('2027-02-01T00:00:00-05:00')
    if now>=end:return [],['expired source offer']
    return [{'id':'daytona-crabby-joe-belly-buster-2027-01-31','city':'Daytona Beach','state':'FL','merchant':"Crabby Joe’s",'title':'Three-course pier dinner for $25','description':'Choose one starter, one main and one dessert from the special menu. See the restaurant’s offer for hours, exclusions and availability.','priceLabel':'$25','startsAt':start.isoformat(timespec='seconds'),'endsAt':end.isoformat(timespec='seconds'),'timezone':'America/New_York','sourceUrl':source['url'],'verifiedAt':now.isoformat(timespec='seconds'),'reviewStatus':'needs-human-review','reviewReason':'Confirm date, local redemption, actual menu terms, duplicate and image rights before public feed.'}],[]

class SameHost(ur.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        if safe_url(newurl).hostname!=safe_url(req.full_url).hostname:raise ValueError('cross-host redirect held')
        return super().redirect_request(req,fp,code,msg,headers,newurl)

def fetch(url):
    p=safe_url(url); opener=ur.build_opener(SameHost()); root=f'https://{p.hostname}'
    robots=rp.RobotFileParser(root+'/robots.txt')
    # Fail closed on unavailable access policy: no retries, login, scraping workarounds.
    with opener.open(ur.Request(root+'/robots.txt',headers={'User-Agent':UA}),timeout=10) as r:robots.parse(r.read(200000).decode('utf-8','replace').splitlines())
    if not robots.can_fetch(UA,url):raise ValueError('robots excludes source')
    with opener.open(ur.Request(url,headers={'User-Agent':UA,'Accept':'text/html'}),timeout=15) as r:
        if r.headers.get_content_type() not in ('text/html','application/xhtml+xml'): raise ValueError('not a supported public HTML document')
        raw=r.read(MAX+1)
        if len(raw)>MAX:raise ValueError('page exceeds size limit')
        return raw.decode(r.headers.get_content_charset() or 'utf-8','replace')

def run(sitemap,registry,out,now,live=False,corporate_only=False,max_seconds=600,get=None,defer_ids=()):
    get=get or fetch
    towns=towns_from_sitemap(sitemap); data=json.loads(pathlib.Path(registry).read_text()); sources=data['sources']; result=[]; reports=[]; seen=set(); review_seen=set(); url_reviewed={}; cached={}; deadline=time.monotonic()+max_seconds
    # Weekly specials can share a first-party URL, but every reviewed offer gets its own exact evidence checks. Failures are also cached, with no retry.
    def fetch_once(url):
        if url not in cached:
            try: cached[url]=(get(url),None)
            except Exception as exc: cached[url]=(None,exc)
        html,error=cached[url]
        if error:raise error
        return html
    for src in sources:
        key=(src['state'],slug(src['city'])); url=src['url']; safe_url(url)
        rec={'town':key,'source':url,'status':'held','candidates':0}
        review_id=src.get('reviewCandidate',{}).get('id') if src.get('adapter') in ('reviewed-tourism-v1','reviewed-publix-v1','reviewed-attraction-v1') else None
        exact_review=bool(isinstance(review_id,str) and review_id)
        if live and time.monotonic()>deadline:rec['reason']='bounded source check budget reached; no refresh'
        elif key not in towns and not (src.get('adapter')=='reviewed-attraction-v1' and src.get('reviewCandidate',{}).get('statewideTravel') is True):rec['reason']='town absent from live sitemap'
        elif corporate_only and not __import__('corporate_policy').approved_merchant(src.get('merchant')):rec['reason']='local independent merchant; owner must post their own Beezio offer'
        elif src.get('sourceType') not in ('official-merchant','official-tourism') or src.get('approvedForScout') is not True:rec['reason']='first-party source not approved for scanning'
        elif src.get('sourceScope')=='chain' and not (src.get('locationEvidenceUrl') and src.get('storeId') and src.get('offerAppliesToStoreVerified') is True):rec['reason']='store exists or regional context only; verify offer applies at exact store first'
        elif exact_review and review_id in defer_ids:rec['reason']=defer_ids[review_id] if isinstance(defer_ids,dict) else 'review deferred'
        elif exact_review and review_id in review_seen:rec['reason']='duplicate reviewed offer'
        elif url in seen and not (exact_review and url_reviewed.get(url)):rec['reason']='duplicate source'
        elif not live:rec['reason']='dry run: no network'
        else:
            repeated_url=url in seen
            seen.add(url);url_reviewed.setdefault(url,exact_review)
            if exact_review:review_seen.add(review_id)
            try:
                html=fetch_once(url)
                if src.get('adapter')=='reviewed-publix-v1':
                    loc=src.get('locationEvidenceUrl',''); store=src.get('storeId',''); keys=src.get('locationEvidenceTerms',[])
                    if up.urlsplit(url).hostname!='www.publix.com' or up.parse_qs(up.urlsplit(url).query).get('setstorenumber')!=[store] or up.urlsplit(loc).hostname!='www.publix.com' or not up.urlsplit(loc).path.startswith('/locations/'+store+'-') or len(keys)<3:
                        raise ValueError('store selected page/location proof invalid')
                    lp=VisibleText();lp.feed(fetch_once(loc));ltext=' '.join(' '.join(lp.parts).split()).casefold()
                    if not all(isinstance(k,str) and k.casefold() in ltext for k in keys):raise ValueError('exact store evidence changed')
                    # Do not accept generic structured offers from a store-selected landing page.
                    candidates,held=[],[]
                else:candidates,held=extract(html,src,now) if not repeated_url else ([],[])
                if src.get('dateEvidenceUrl'):
                    date_parser=VisibleText();date_parser.feed(fetch_once(src['dateEvidenceUrl']));date_text=' '.join(' '.join(date_parser.parts).split()).casefold()
                    date_terms=src.get('dateEvidenceTerms',[])
                    if len(date_terms)<3 or not all(isinstance(k,str) and k.casefold() in date_text for k in date_terms):raise ValueError('separate dated source terms changed')
                extra,extra_held=dated_local_adapter(html,src,now);candidates+=extra;held+=extra_held;result.extend(candidates);rec.update(status='review',candidates=len(candidates),reason='; '.join(sorted(set(held))) or ('structured offer found' if candidates else 'no explicit dated structured offer; human source review required'))
            except Exception as e:rec['reason']=f'{type(e).__name__}: {e}'
        reports.append(rec)
    unique={o['id']:o for o in result}; registered={(s['state'],slug(s['city'])) for s in sources}; output={'generatedAt':now.isoformat(timespec='seconds'),'townCount':len(towns),'registeredTownCount':len(registered & set(towns)),'townsWithoutSources':[{'state':s,'slug':c,'url':towns[(s,c)]} for s,c in sorted(set(towns)-registered)],'candidates':list(unique.values()),'sources':reports,'publication':'review only; no writes to GitHub, Supabase, or live site'}
    pathlib.Path(out).write_text(json.dumps(output,indent=2,ensure_ascii=False)+'\n');return output

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--sitemap',required=True);p.add_argument('--registry',required=True);p.add_argument('--out',required=True);p.add_argument('--live',action='store_true',help='read approved public sources; default is offline inventory');p.add_argument('--corporate-only',action='store_true');a=p.parse_args();o=run(a.sitemap,a.registry,a.out,dt.datetime.now(UTC).replace(microsecond=0),a.live,a.corporate_only);print(f"{o['townCount']} town routes; {o['registeredTownCount']} configured; {len(o['candidates'])} candidates, all review-only")
