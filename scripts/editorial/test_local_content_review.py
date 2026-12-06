import json
import unittest
from datetime import datetime, timezone
from unittest.mock import patch

import local_content_review as c

NOW = datetime(2026, 12, 6, tzinfo=timezone.utc)
START = "20261212T080000"
END = "20261212T133000"


def event(uid="10", *, city="Daytona Beach FL 32118", start=START,
          end=END, location="123 Mock Avenue", url=None, extra=""):
    return f"""BEGIN:VEVENT
UID:{uid}
SUMMARY:Fixture title
DTSTART;TZID=America/New_York:{start}
DTEND;TZID=America/New_York:{end}
LOCATION:<p>{location}</p> - {city}
DESCRIPTION:{url or f'https://www.daytonabeach.gov/calendar.aspx?EID={uid}'}
{extra}
END:VEVENT"""


def cal(*events):
    return "BEGIN:VCALENDAR\r\n" + "\r\n".join(events) + "\r\nEND:VCALENDAR\r\n"


class LocalReviewTest(unittest.TestCase):
    def test_exact_place_time_link_and_duplicate(self):
        rows, skipped = c.parse_ical(cal(event(), event(), event("11", city="Daytona Beach Shores FL 32118")),
                                     c.DAYTONA, NOW)
        self.assertEqual(skipped, 1)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["startsAt"], "2026-12-12T08:00:00-05:00")
        self.assertTrue(rows[0]["sourceUrl"].endswith("?EID=10"))
        self.assertNotIn("<p>", rows[0]["venue"])

    def test_unusable_and_unverified_are_withheld(self):
        for bad in (event(extra="RRULE:FREQ=WEEKLY"), event(end="20261212"),
                    event(location="Mock Venue"), event(end="20261212T060000"),
                    event(url="https://other.example/calendar.aspx?EID=10"),
                    event(url="https://www.daytonabeach.gov/calendar.aspx?EID=11")):
            with self.subTest(bad=bad):
                self.assertEqual(c.parse_ical(cal(bad), c.DAYTONA, NOW), ([], 1))

    def test_cancellation_conflict_and_expiry(self):
        self.assertEqual(c.parse_ical(cal(event(), event(extra="STATUS:CANCELLED")), c.DAYTONA, NOW), ([], 0))
        self.assertEqual(c.parse_ical(cal(event(), event(location="321 Mock Avenue")), c.DAYTONA, NOW), ([], 1))
        self.assertEqual(c.parse_ical(cal(event()), c.DAYTONA, datetime(2026, 12, 13, tzinfo=timezone.utc)), ([], 0))

    def test_bad_calendar_and_daylight_times_fail_closed(self):
        with self.assertRaises(ValueError):
            c.parse_ical("<html>service offline</html>", c.DAYTONA, NOW)
        with self.assertRaises(ValueError):
            c.to_dt("20261101T013000", "TZID=America/New_York", c.ZoneInfo("America/New_York"))

    @patch.object(c, "read_url")
    def test_town_index_rejects_partial_snapshot(self, mock):
        mock.side_effect = [json.dumps({"schema": 1, "states": {"FL": 2}}),
                            json.dumps({"schema": 1, "state": "FL", "towns": [["daytona-beach", "Daytona Beach"]]})]
        with self.assertRaises(ValueError):
            c.load_public_cities()

    @patch.object(c, "read_url")
    def test_owner_counts_only_read_public_fields(self, mock):
        h = NOW + c.timedelta(days=7)
        with self.assertRaises(ValueError):
            c.load_first_party_events("sb_secret_not_allowed", NOW, h)
        self.assertIsNone(c.load_first_party_events("", NOW, h))
        mock.assert_not_called()
        mock.return_value = '[{"city":"Daytona Beach","state":"FL","starts_at":"2026-12-09T13:00:00Z","ends_at":"2026-12-09T17:00:00Z"}]'
        rows = c.load_first_party_events("sb_publishable_fixture", NOW, h)
        self.assertEqual(c.counts(rows, {("daytona beach", "FL"): "daytona-beach-fl"}, NOW, h), {("daytona beach", "FL"): 1})
        url = mock.call_args.args[0]
        self.assertIn("status=eq.published", url)
        self.assertNotIn("owner_user_id", url)
        self.assertNotIn("sb_publishable_fixture", url)


if __name__ == "__main__":
    unittest.main()
