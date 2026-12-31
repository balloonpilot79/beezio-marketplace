"""Wait for raw critical preview routes to propagate; never deploy or issue receipts."""
import argparse
import re
import time
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

ROUTES = {
    '/': ('Bringing Business Back to Main Street', '/national-deals', '/site-index'),
    '/directory/ia/ottumwa': ('Local businesses in Ottumwa', 'OpenStreetMap contributors'),
    '/directory/ia/ottumwa/deals': ('Coupons &amp; Deals in Ottumwa', 'See official offer'),
    '/directory/ca/sonoma/node-2854386382': ('Cafe Scooteria', 'Sonoma'),
    '/national-deals': ('Daily Deals', 'Vacation, hotel &amp; attraction savings'),
    '/site-index?state=IA': ('Town directories in Iowa', '/directory/ia/ottumwa'),
    '/store/christiansicecream': ('Christian', 'Ice Cream'),
}


def fetch(base, path, timeout):
    request = Request(base + path, headers={'User-Agent': 'Beezio search readiness verification/1.0'})
    try:
        reply = urlopen(request, timeout=timeout)
    except HTTPError as err:
        reply = err
    with reply:
        # Never accept another origin as evidence for this immutable deployment.
        if urlsplit(reply.geturl()).netloc != urlsplit(base).netloc:
            raise RuntimeError(f'{path}: redirected outside immutable preview')
        body = reply.read(10_000_000).decode('utf-8', 'replace') if reply.status == 200 else ''
        return reply.status, body


def wait(base, timeout=150, interval=15, *, fetch_route=fetch, clock=time.monotonic, sleep=time.sleep):
    if not re.fullmatch(r'https://[a-z0-9-]+\.beezio-coupon-review\.pages\.dev', base):
        raise ValueError('Use the immutable coupon-review HTTPS deployment origin only')
    if not 0 < timeout <= 180 or not 0 < interval <= 20:
        raise ValueError('Invalid bounded readiness timing')
    deadline = clock() + timeout
    pending = dict(ROUTES)
    while pending:
        for path, required in list(pending.items()):
            remaining = deadline - clock()
            if remaining <= 0:
                raise TimeoutError(f'Preview routes not ready: {", ".join(pending)}')
            status, body = fetch_route(base, path, min(15, remaining))
            print(f'Edge readiness {path}: {status}', flush=True)
            if status == 404 or 500 <= status <= 599:
                continue
            if status != 200:
                raise RuntimeError(f'{path}: unexpected HTTP {status}')
            if ('Setting up your marketplace...' in body or '<h1' not in body
                    or not all(term.casefold() in body.casefold() for term in required)):
                raise RuntimeError(f'{path}: HTTP 200 lacks real expected content; not retrying')
            del pending[path]
        if pending:
            remaining = deadline - clock()
            if remaining <= 0:
                raise TimeoutError(f'Preview routes not ready: {", ".join(pending)}')
            sleep(min(interval, remaining))
    print('Critical raw routes ready; run full strict smoke checks next.', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--base', required=True)
    args = parser.parse_args()
    wait(args.base)
