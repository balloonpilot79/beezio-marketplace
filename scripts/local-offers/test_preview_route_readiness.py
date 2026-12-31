"""Read-only deterministic fixtures for the Cloudflare preview readiness gate."""
import contextlib
import io
import unittest

from preview_route_readiness import ROUTES, wait

BASE = 'https://df7c0af9.beezio-coupon-review.pages.dev'


class Clock:
    now = 0
    def __call__(self):
        return self.now
    def sleep(self, seconds):
        self.now += seconds


def healthy(path):
    return 200, '<h1>' + ' '.join(ROUTES[path]) + '</h1>'


class PreviewReadinessTests(unittest.TestCase):
    def run_wait(self, fetch, clock=None, **kwargs):
        clock = clock or Clock()
        with contextlib.redirect_stdout(io.StringIO()):
            wait(BASE, fetch_route=fetch, clock=clock, sleep=clock.sleep, **kwargs)

    def test_cold_town_and_deal_routes_eventually_ready(self):
        clock = Clock()
        calls = []
        def fetch(base, path, timeout):
            self.assertEqual(base, BASE)
            calls.append(path)
            if path == '/directory/ia/ottumwa' and calls.count(path) < 3:
                return 404, ''
            if path == '/directory/ia/ottumwa/deals' and calls.count(path) < 4:
                return 503, ''
            return healthy(path)
        self.run_wait(fetch, clock)
        self.assertEqual(clock.now, 45)
        self.assertEqual(calls.count('/'), 1)
        self.assertEqual(calls.count('/directory/ia/ottumwa'), 3)
        self.assertEqual(calls.count('/directory/ia/ottumwa/deals'), 4)

    def test_persistent_404_is_bounded(self):
        clock = Clock()
        calls = []
        def fetch(base, path, timeout):
            calls.append((path, timeout))
            return 404, ''
        with self.assertRaises(TimeoutError):
            self.run_wait(fetch, clock, timeout=31)
        self.assertEqual(clock.now, 31)
        self.assertLessEqual(max(t for _, t in calls), 15)
        self.assertEqual(len(calls), 3 * len(ROUTES))
        self.assertTrue(any(t == 1 for _, t in calls))

    def test_shell_or_missing_content_fails_without_retry(self):
        for body in ('<h1>Setting up your marketplace...</h1>', '<h1>Unrelated content</h1>'):
            clock = Clock()
            with self.assertRaisesRegex(RuntimeError, 'not retrying'):
                self.run_wait(lambda *_: (200, body), clock)
            self.assertEqual(clock.now, 0)

    def test_403_is_not_retried(self):
        clock = Clock()
        with self.assertRaisesRegex(RuntimeError, '403'):
            self.run_wait(lambda *_: (403, ''), clock)
        self.assertEqual(clock.now, 0)

    def test_alias_and_production_origins_rejected_before_request(self):
        for origin in ('https://beezio.co', 'https://beezio-coupon-review.pages.dev', 'https://example.com'):
            with self.assertRaises(ValueError):
                wait(origin, fetch_route=lambda *_: self.fail('must not request invalid origin'))


if __name__ == '__main__':
    unittest.main()
