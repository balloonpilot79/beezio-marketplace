"""Verify the same raw HTML a crawler receives; no JS or private data."""
import argparse
import json
import re
from html.parser import HTMLParser
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree


class CanonicalParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.canonicals = []

    def handle_starttag(self, tag, attrs):
        if tag == 'link':
            fields = dict(attrs)
            if fields.get('rel', '').casefold() == 'canonical':
                self.canonicals.append(fields.get('href'))


def check(base, preview=False):
    host = urlsplit(base).hostname or ''
    assert base == f'https://{host}', 'Use a safe HTTPS site origin only'
    assert host in {'beezio.co', 'www.beezio.co', 'beezio-main.pages.dev', 'beezio-coupon-review.pages.dev'} or re.fullmatch(r'[a-z0-9-]+\.beezio-(?:main|coupon-review)\.pages\.dev',host), 'Unexpected site origin'
    def read(path, expected=200):
        try:
            reply=urlopen(Request(base+path,headers={'User-Agent':'Beezio search readiness verification/1.0'}),timeout=20)
        except HTTPError as err: reply=err
        with reply:
            assert reply.status==expected, f'{path}: got {reply.status}, expected {expected}'
            text=reply.read(10_000_000).decode('utf-8','replace'); robots=reply.headers.get('X-Robots-Tag','')
        print(f'{path}: {expected}, {len(text)} bytes')
        return text,robots
    def html(path, *required, canonical=None):
        body,robots=read(path)
        assert 'Setting up your marketplace...' not in body, f'{path}: loading shell in initial HTML'
        assert '<h1' in body and all(x.casefold() in body.casefold() for x in required), f'{path}: missing real page content: {required}'
        parser=CanonicalParser(); parser.feed(body)
        expected='https://beezio.co'+(canonical or path)
        assert parser.canonicals == [expected], f'{path}: expected exactly one canonical {expected}, got {parser.canonicals}'
        if preview:
            assert 'noindex' in robots.lower() or re.search(r'<meta[^>]+name=["\']robots["\'][^>]+content=["\'][^"\']*noindex',body,re.I), f'{path}: preview indexing not blocked'
        else:
            assert 'noindex' not in robots.lower() and not re.search(r'<meta[^>]+name=["\']robots["\'][^>]+content=["\'][^"\']*noindex',body,re.I), f'{path}: production discovery accidentally blocked'
        return body
    html('/','Bringing Business Back to Main Street','/national-deals','/site-index','/stores')
    html('/?boot_bust=1788456450629','Bringing Business Back to Main Street','/national-deals','/site-index',canonical='/')
    town=html('/directory/ia/ottumwa','Local businesses in Ottumwa','OpenStreetMap contributors')
    assert town.count('<li>')>=15, 'Ottumwa needs genuine listing rows'
    deal=html('/directory/ia/ottumwa/deals','Coupons &amp; Deals in Ottumwa','See official offer')
    assert '<article' in deal, 'Deal HTML missing real offers'
    html('/directory/ca/sonoma/node-2854386382','Cafe Scooteria','Sonoma')
    html('/national-deals','Daily Deals','Vacation, hotel &amp; attraction savings','View official attraction offer')
    # Match an exact current share route to its static JPEG; no rendering service
    # or generic marketplace image may stand in for the distinct offer.
    manifest_text,_=read('/share/daily/manifest.json')
    cards=json.loads(manifest_text); assert 0<len(cards)<=5000, 'Missing/oversized deal share manifest'
    for kind in ('national','local'):
        eligible=[card for card in cards if ('/national/' in card)==(kind=='national')]
        matched=False
        for card in eligible[:30]:
            if kind=='national': route='/national-deals?coupon='+card.split('/')[-1][:-4]
            else:
                state,city,dealid=card.split('/')[-3:];route='/directory/'+state+'/'+city+'/deals/'+dealid[:-4]
            try:
                content=html(route,'Local businesses, come join us for FREE!')
            except AssertionError as err:
                if 'got 404' in str(err): continue
                raise
            assert ('https://beezio.co'+card) in content, f'{route}: missing individual social card'
            with urlopen(Request(base+card,method='HEAD',headers={'User-Agent':'Beezio share readiness verification/1.0'}),timeout=20) as res:
                assert res.status==200 and res.headers.get('Content-Type','').startswith('image/jpeg'), f'{card}: invalid JPEG'
            matched=True;break
        if eligible: assert matched, f'No current {kind} share card passed'
    body,robots=read('/national-deals?coupon=not-a-real-deal',404)
    assert 'noindex' in robots.lower(), 'Invalid selected national deal must not be indexed'
    html('/site-index?state=IA','Town directories in Iowa','/directory/ia/ottumwa')
    html('/store/christiansicecream','Christian','Ice Cream')
    body,robots=read('/directory/ia/ottumwa/deals/not-a-real-deal',404);assert 'noindex' in robots.lower() and 'Offer no longer listed' in body
    robots_txt,_=read('/robots.txt'); assert 'Sitemap: https://beezio.co/sitemap.xml' in robots_txt and 'Sitemap: https://beezio.co/business-sitemap.xml' in robots_txt and 'Sitemap: https://beezio.co/coupon-sitemap.xml' in robots_txt
    sitemap,_=read('/sitemap.xml'); root=ElementTree.fromstring(sitemap); ns={'s':'http://www.sitemaps.org/schemas/sitemap/0.9'}
    locs=[n.text or '' for n in root.findall('.//s:loc',ns)]; towns={s for s in locs if re.fullmatch(r'https://beezio\.co/directory/[a-z]{2}/[a-z0-9-]+',s)}
    assert len(towns)>=100, f'Main sitemap only has {len(towns)} town URLs'; print(f'Indexable town URLs: {len(towns)}')
    coupon_map,_=read('/coupon-sitemap.xml')
    coupon_locs=[n.text or '' for n in ElementTree.fromstring(coupon_map).findall('.//s:loc',ns)]
    if not preview:
        national_locs=[url for url in coupon_locs if url.startswith('https://beezio.co/national-deals?coupon=')]
        assert national_locs, 'Current national deal details missing from coupon sitemap'
        html(national_locs[0].removeprefix('https://beezio.co'),'Official offer')
    else:
        assert not coupon_locs, 'Preview coupon sitemap must not expose URLs'
    business,_=read('/business-sitemap.xml'); assert 'sitemapindex' in business and 'town=' in business

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--base',default='https://beezio.co');parser.add_argument('--preview',action='store_true');args=parser.parse_args();check(args.base,args.preview)
