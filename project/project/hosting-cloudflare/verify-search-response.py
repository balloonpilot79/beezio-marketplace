"""Verify the same raw HTML a crawler receives; no JS or private data."""
import argparse
import re
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree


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
    def html(path, *required):
        body,robots=read(path)
        assert 'Setting up your marketplace...' not in body, f'{path}: loading shell in initial HTML'
        assert '<h1' in body and all(x.casefold() in body.casefold() for x in required), f'{path}: missing real page content: {required}'
        assert re.search(r'<link[^>]+rel=["\']canonical["\'][^>]+href=["\']https://beezio\.co/',body,re.I), f'{path}: missing production canonical'
        if preview:
            assert 'noindex' in robots.lower() or re.search(r'<meta[^>]+name=["\']robots["\'][^>]+content=["\'][^"\']*noindex',body,re.I), f'{path}: preview indexing not blocked'
        return body
    html('/','Bringing Business Back to Main Street','/national-deals','/site-index')
    town=html('/directory/ia/ottumwa','Local businesses in Ottumwa','OpenStreetMap contributors')
    assert town.count('<li>')>=15, 'Ottumwa needs genuine listing rows'
    deal=html('/directory/ia/ottumwa/deals','Coupons &amp; Deals in Ottumwa','See official offer')
    assert '<article' in deal, 'Deal HTML missing real offers'
    html('/directory/ca/sonoma/node-2854386382','Cafe Scooteria','Sonoma')
    html('/national-deals','Daily Deals','Vacation, hotel &amp; attraction savings','View official attraction offer')
    html('/site-index?state=IA','Town directories in Iowa','/directory/ia/ottumwa')
    html('/store/christiansicecream','Christian','Ice Cream')
    body,robots=read('/directory/ia/ottumwa/deals/not-a-real-deal',404);assert 'noindex' in robots.lower() and 'Offer no longer listed' in body
    robots_txt,_=read('/robots.txt'); assert 'Sitemap: https://beezio.co/sitemap.xml' in robots_txt and 'Sitemap: https://beezio.co/business-sitemap.xml' in robots_txt
    sitemap,_=read('/sitemap.xml'); root=ElementTree.fromstring(sitemap); ns={'s':'http://www.sitemaps.org/schemas/sitemap/0.9'}
    locs=[n.text or '' for n in root.findall('.//s:loc',ns)]; towns={s for s in locs if re.fullmatch(r'https://beezio\.co/directory/[a-z]{2}/[a-z0-9-]+',s)}
    assert len(towns)>=100, f'Main sitemap only has {len(towns)} town URLs'; print(f'Indexable town URLs: {len(towns)}')
    business,_=read('/business-sitemap.xml'); assert 'sitemapindex' in business and 'town=' in business

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--base',default='https://beezio.co');parser.add_argument('--preview',action='store_true');args=parser.parse_args();check(args.base,args.preview)
