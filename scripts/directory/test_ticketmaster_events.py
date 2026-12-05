import json
import unittest
from datetime import datetime, timezone
from unittest.mock import patch
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlsplit

from ticketmaster_events import TicketmasterError, fetch_town_events


NOW = datetime(2026, 12, 5, 10, tzinfo=timezone.utc)
MARKET = {"point": {"lat": 41.02, "lon": -92.41}}


def event(event_id, **overrides):
    return {
        "id": event_id,
        "name": "Local Concert",
        "url": "https://www.ticketmaster.com/event/abc",
        "dates": {"start": {"localDate": "2026-12-10", "localTime": "18:00:00",
                            "dateTime": "2026-12-11T00:00:00Z"}},
        "images": [
            {"url": "https://example.com/large.jpg", "ratio": "16_9", "width": 1600},
            {"url": "https://example.com/card.jpg", "ratio": "16_9", "width": 640},
        ],
        "_embedded": {"venues": [{"name": "Town Hall", "address": {"line1": "123 Main St"},
                                  "city": {"name": "Ottumwa"}, "state": {"stateCode": "IA"},
                                  "postalCode": "52501"}]},
        **overrides,
    }


class TicketmasterEventsTests(unittest.TestCase):
    @patch("ticketmaster_events._api_search")
    def test_dense_town_never_queries_fallback(self, search):
        search.return_value = [event("c"), event("b"), event("a")]
        actual = fetch_town_events(MARKET, "key", now=NOW)
        self.assertEqual(actual["radius_miles"], 20)
        self.assertEqual(actual["expires_at"], "2026-12-06T10:00:00+00:00")
        self.assertEqual([row["id"] for row in actual["events"]], ["a", "b", "c"])
        self.assertEqual(actual["events"][0], {
            "id": "a", "title": "Local Concert",
            "start_datetime": "2026-12-11T00:00:00+00:00",
            "local_date": "2026-12-10", "local_time": "18:00:00",
            "venue": "Town Hall", "city": "Ottumwa", "state": "IA",
            "street_address": "123 Main St", "postal_code": "52501",
            "image_url": "https://example.com/card.jpg",
            "info_url": "https://www.ticketmaster.com/event/abc",
        })
        search.assert_called_once()
        self.assertEqual(search.call_args.args[3], 20)

    @patch("ticketmaster_events._api_search")
    def test_sparse_town_uses_fallback_and_dedupes(self, search):
        search.side_effect = [
            [event("a"), event("a"), event("unsafe", url="javascript:alert(1)")],
            [event("a"), event("b"), event("c")],
        ]
        actual = fetch_town_events(MARKET, "key", now=NOW)
        self.assertEqual(actual["radius_miles"], 45)
        self.assertEqual([item.args[3] for item in search.call_args_list], [20, 45])
        self.assertEqual([row["id"] for row in actual["events"]], ["a", "b", "c"])

    @patch("ticketmaster_events._api_search")
    def test_does_not_show_past_cancelled_tbd_or_secret_url(self, search):
        search.return_value = [
            event("past", dates={"start": {"localDate":"2026-12-01"}}),
            event("too_far", dates={"start": {"localDate":"2027-02-10"}}),
            event("cancel", dates={"status": {"code":"cancelled"}, "start":{"localDate":"2026-12-10"}}),
            event("tbd", dates={"start":{"localDate":"2026-12-10", "dateTBD":True}}),
            event("key", url="https://example.com/?apikey=private"),
            event("tba", dates={"start": {"localDate":"2026-12-10", "timeTBA":True,
                                        "dateTime":"2026-12-10T18:00:00Z", "localTime":"18:00:00"}}),
            event("local", dates={"timezone":"America/Chicago", "start":{
                "localDate":"2026-12-10", "localTime":"19:30:00"}}),
        ]
        items = fetch_town_events(MARKET, "key", now=NOW)["events"]
        self.assertEqual([row["id"] for row in items], ["local","tba"])
        self.assertIsNone(items[1]["start_datetime"])
        self.assertIsNone(items[1]["local_time"])
        self.assertEqual(items[0]["start_datetime"], "2026-12-11T01:30:00+00:00")

    @patch("ticketmaster_events.build_opener")
    def test_request_endpoint_and_60_day_parameters(self, builder):
        response = builder.return_value.open.return_value.__enter__.return_value
        response.read.return_value = json.dumps({"_embedded":{"events":[event(x) for x in ("a", "b", "c")]}}).encode()
        fetch_town_events(MARKET, "secret-for-test", now=NOW)
        req = builder.return_value.open.call_args.args[0]
        url = urlsplit(req.full_url)
        self.assertEqual(url.hostname, "app.ticketmaster.com")
        self.assertEqual(url.path, "/discovery/v2/events.json")
        args = parse_qs(url.query)
        self.assertEqual(args["latlong"], ["41.020000,-92.410000"])
        self.assertEqual(args["radius"], ["20"])
        self.assertEqual(args["unit"], ["miles"])
        self.assertEqual(args["startDateTime"], ["2026-12-05T10:00:00Z"])
        self.assertEqual(args["endDateTime"], ["2027-02-03T10:00:00Z"])
        self.assertEqual(args["apikey"], ["secret-for-test"])

    @patch("ticketmaster_events.build_opener")
    def test_error_redaction_and_missing_key(self, builder):
        with self.assertRaisesRegex(TicketmasterError, "not configured"):
            fetch_town_events(MARKET, "  ", now=NOW)
        builder.assert_not_called()
        for error, reason in (
            (HTTPError("https://example.com/?apikey=secret-for-test", 429, "secret-for-test", {}, None), "HTTP 429"),
            (URLError("secret-for-test"), "could not connect"),
        ):
            builder.return_value.open.side_effect = error
            with self.assertRaises(TicketmasterError) as raised:
                fetch_town_events(MARKET, "secret-for-test", now=NOW)
            self.assertIn(reason, str(raised.exception))
            self.assertNotIn("secret-for-test", str(raised.exception))
            self.assertTrue(raised.exception.__suppress_context__)

    @patch("ticketmaster_events._api_search")
    def test_invalid_center_is_not_queried(self, search):
        with self.assertRaisesRegex(TicketmasterError, "no valid center"):
            fetch_town_events({"point":{"lat":float("nan"), "lon":-92}}, "key", now=NOW)
        search.assert_not_called()


if __name__ == "__main__":
    unittest.main()
