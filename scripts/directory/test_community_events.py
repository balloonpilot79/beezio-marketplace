import json
import socket
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from community_events import CommunityEventError, _request, fetch_town_events

NOW = datetime(2026, 12, 5, 10, tzinfo=timezone.utc)
MARKET = {"name": "Ottumwa", "state": "IA", "slug": "ottumwa-ia"}
CALENDARS = {
    "version": 1, "towns": {"ottumwa-ia": {"time_zone": "America/Chicago", "feeds": [
        {"name": "Town calendar", "url": "https://example.gov/calendar.rss", "format": "rss", "scope": "town"},
        {"name": "Library calendar", "url": "https://library.example.org/calendar.ics", "format": "ics", "scope": "town"},
    ]}},
}
RSS = b"""<rss xmlns:event="https://example.org/events" version="2.0"><channel>
<item><title>Just an article</title><pubDate>2026-12-20</pubDate></item>
<item><title>Winter Market</title><event:startDate>2026-12-10T18:00:00-06:00</event:startDate>
<event:location>Town Hall</event:location><link>https://example.gov/events/market</link></item>
<item><title>Too late</title><event:startDate>2027-02-10</event:startDate></item>
<item><title>Past</title><event:startDate>2026-12-04</event:startDate></item>
</channel></rss>"""
ICS = b"""BEGIN:VCALENDAR
BEGIN:VEVENT
SUMMARY:Winter Market
DTSTART;TZID=America/Chicago:20261210T180000
LOCATION:Town Hall
END:VEVENT
BEGIN:VEVENT
SUMMARY:Library Storytime
DTSTART;VALUE=DATE:20261211
LOCATION:Library
URL:https://library.example.org/events/storytime
END:VEVENT
BEGIN:VEVENT
SUMMARY:Canceled craft event
DTSTART:20261211T060000Z
LOCATION:Library
STATUS:CANCELLED
END:VEVENT
END:VCALENDAR"""
DB_ID = "11111111-1111-4111-8111-111111111111"
DB_REPLY = json.dumps([{"id": DB_ID, "title": "Music Club", "venue": "Auditorium",
                       "starts_at": "2026-12-08T01:00:00+00:00", "zip": "52501",
                       "image_url": None, "event_url": "https://host.example.com/?api_key=bad"}]).encode()


class CommunityEventTests(unittest.TestCase):
    def config(self, data=CALENDARS):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        path = Path(directory.name) / "feeds.json"
        path.write_text(json.dumps(data))
        return path

    @patch("community_events._request")
    def test_default_has_no_external_sources_and_no_storage(self, request):
        result = fetch_town_events(MARKET, now=NOW)
        self.assertEqual(result["events"], [])
        self.assertEqual(result["expires_at"], "2026-12-06T10:00:00+00:00")
        request.assert_not_called()

    @patch("community_events._request")
    def test_exact_config_scoping_normalization_dedupe_and_private_query(self, request):
        request.side_effect = [DB_REPLY, RSS, ICS]
        storage = SimpleNamespace(base="https://local.supabase.co", headers={"Authorization":"Bearer fake"})
        events = fetch_town_events(MARKET, storage, now=NOW, feeds_path=self.config())["events"]
        self.assertEqual([x["title"] for x in events], ["Music Club", "Winter Market", "Library Storytime"])
        self.assertEqual([x["source"] for x in events], ["Community submission", "Town calendar", "Library calendar"])
        self.assertEqual(events[0]["local_date"], "2026-12-07")
        self.assertEqual(events[0]["local_time"], "19:00:00")
        self.assertEqual(events[0]["time_zone"], "America/Chicago")
        self.assertEqual(events[0]["info_url"], "https://beezio.co/events/" + DB_ID)
        self.assertEqual(events[1]["start_datetime"], "2026-12-11T00:00:00+00:00")
        self.assertIsNone(events[2]["start_datetime"])
        self.assertIsNone(events[2]["local_time"])
        self.assertTrue(all(x["city"] == "Ottumwa" and x["state"] == "IA" for x in events))
        rpc = request.call_args_list[0]
        self.assertEqual(rpc.args[0], storage.base + "/rest/v1/rpc/directory_publishable_community_events")
        self.assertEqual(json.loads(rpc.kwargs["body"]), {"town_city":"Ottumwa","town_state":"IA",
            "window_start":"2026-12-05T10:00:00+00:00","window_end":"2027-02-03T10:00:00+00:00"})
        request.reset_mock()
        other = {"slug": "daytona-beach-fl", "name": "Daytona Beach", "state": "FL"}
        self.assertEqual(fetch_town_events(other, now=NOW, feeds_path=self.config())["events"], [])
        request.assert_not_called()

    @patch("community_events._request")
    def test_entity_decl_is_rejected_and_other_source_survives(self, request):
        request.side_effect = [b'<!DOCTYPE d [<!ENTITY x SYSTEM "file:///etc/passwd">]><rss>&x;</rss>', ICS]
        events = fetch_town_events(MARKET, now=NOW, feeds_path=self.config())["events"]
        self.assertEqual([event["title"] for event in events], ["Winter Market", "Library Storytime"])
        self.assertTrue(all(event["source"] == "Library calendar" for event in events))

    @patch("community_events._request")
    def test_config_rejects_local_secret_and_unscoped_urls(self, request):
        for url, scope in (
            ("https://127.0.0.1/calendar.rss", "town"), ("http://example.org/calendar.rss", "town"),
            ("https://example.org/calendar.rss?token=private", "town"), ("https://example.org/calendar.rss", "state"),
            ("https://user:secret@example.org/calendar.rss", "town"),
        ):
            with self.subTest(url=url, scope=scope):
                path = self.config({"version":1,"towns":{"ottumwa-ia":{"feeds":[
                    {"name":"Unsafe", "url":url, "format":"rss", "scope":scope}
                ]}}})
                with self.assertRaises(CommunityEventError) as error:
                    fetch_town_events(MARKET, now=NOW, feeds_path=path)
                self.assertNotIn("secret", str(error.exception))
        request.assert_not_called()

    @patch("community_events._PinnedHttpsConnection")
    @patch("community_events.socket.getaddrinfo")
    def test_external_transport_blocks_every_mixed_private_dns_answer(self, dns, connect):
        for blocked_family, blocked_ip in (
            (socket.AF_INET,"127.0.0.1"), (socket.AF_INET,"169.254.169.254"),
            (socket.AF_INET,"100.64.0.1"), (socket.AF_INET6,"::ffff:10.0.0.1"),
        ):
            dns.return_value = [
                (socket.AF_INET, socket.SOCK_STREAM, 0, "", ("93.184.215.14", 443)),
                (blocked_family, socket.SOCK_STREAM, 0, "", (blocked_ip, 443)),
            ]
            with self.assertRaisesRegex(CommunityEventError, "only to public"):
                _request("https://example.org/example-feed", approved_feed=True)
        connect.assert_not_called()

    @patch("community_events._PinnedHttpsConnection")
    @patch("community_events.socket.getaddrinfo")
    def test_external_transport_connects_to_vetted_peer_and_never_follows_redirects(self, dns, connect):
        dns.return_value = [(socket.AF_INET, socket.SOCK_STREAM, 0, "", ("93.184.215.14", 443))]
        response = connect.return_value.getresponse.return_value.__enter__.return_value
        response.status = 302
        with self.assertRaisesRegex(CommunityEventError, "HTTP success") as error:
            _request("https://example.org/private-path", approved_feed=True)
        self.assertNotIn("private-path", str(error.exception))
        connect.assert_called_once_with("example.org", "93.184.215.14")
        dns.assert_called_once()
        response.status = 200
        response.read.return_value = b"<rss/>"
        self.assertEqual(_request("https://example.org/approved-feed", approved_feed=True), b"<rss/>")

    @patch("community_events._request", side_effect=CommunityEventError("fake upstream failure"))
    def test_failed_sources_return_empty_without_blocking_the_town(self, request):
        self.assertEqual(fetch_town_events(MARKET, now=NOW, feeds_path=self.config())["events"], [])
        self.assertEqual(request.call_count, 2)


if __name__ == "__main__":
    unittest.main()
