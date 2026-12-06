"""Read-only municipal calendar review and city content coverage. Never publishes."""

import argparse
import base64
import json
import os
import re
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2]
DAYTONA = {
    "city": "Daytona Beach", "state": "FL", "zone": "America/New_York",
    "host": "www.daytonabeach.gov", "label": "City of Daytona Beach",
    "url": "https://www.daytonabeach.gov/common/modules/iCalendar/iCalendar.aspx?catID=28&feed=calendar",
}
SOURCES = (DAYTONA,)
INDEX = "https://jzciypbdqkuwrepbfipx.supabase.co/storage/v1/object/public/directory-public/v1/"
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
STATE = re.compile(r"[A-Z]{2}")
ISO_ICAL = re.compile(r"\d{8}T\d{6}Z?")
MAX_BYTES = 1_048_576


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def read_url(url, accept, opener=None, headers=None):
    if opener is None:
        opener = build_opener(NoRedirect()).open
    with opener(Request(url, headers={"Accept": accept, "User-Agent": "Beezio calendar review/1.0", **(headers or {})}),
                timeout=12) as response:
        payload = response.read(MAX_BYTES + 1)
    if len(payload) > MAX_BYTES:
        raise ValueError("Source response exceeded size limit")
    return payload.decode("utf-8-sig")


class TextOnly(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)


def plain(raw, limit):
    html = TextOnly()
    html.feed(re.sub(r"\\([nN,;\\])", lambda m: " " if m[1].lower() == "n" else m[1], raw))
    value = " ".join(" ".join(html.parts).split()).strip(" -")
    if not value or len(value) > limit or "<" in value or ">" in value:
        raise ValueError("Missing or unsafe factual field")
    return value


def to_dt(raw, params, town_zone):
    if not ISO_ICAL.fullmatch(raw):
        raise ValueError("Source must provide an exact date and time")
    if raw.endswith("Z"):
        if params:
            raise ValueError("Ambiguous UTC timestamp")
        return datetime.strptime(raw[:-1], "%Y%m%dT%H%M%S").replace(tzinfo=timezone.utc).astimezone(town_zone)
    if params != "TZID=" + town_zone.key:
        raise ValueError("Unknown or mismatched timezone")
    local = datetime.strptime(raw, "%Y%m%dT%H%M%S")
    zoned = local.replace(tzinfo=town_zone)
    if zoned.utcoffset() != local.replace(tzinfo=town_zone, fold=1).utcoffset():
        raise ValueError("Ambiguous or nonexistent daylight-saving wall time")
    return zoned


def event_url(props, source, uid):
    """CivicPlus uses URL for the feed itself and links the event in DESCRIPTION."""
    for field in ("URL", "DESCRIPTION"):
        for _, value in props.get(field, ()):
            links = re.findall(r"https://[^\s<>]+", value)
            for link in links:
                try:
                    uri = urlsplit(link)
                except ValueError:
                    continue
                if (uri.scheme == "https" and uri.netloc == source["host"]
                        and uri.path.casefold() == "/calendar.aspx"
                        and parse_qs(uri.query) == {"EID": [uid]}):
                    return f"https://{source['host']}/calendar.aspx?EID={uid}"
    raise ValueError("Missing source-verified event link")


def parse_ical(payload, source, now, days=45):
    lines = re.sub(r"\r?\n[ \t]", "", payload).splitlines()
    if not lines or lines[0] != "BEGIN:VCALENDAR" or "END:VCALENDAR" not in lines:
        raise ValueError("Invalid iCalendar document")
    blocks = []
    current = None
    for line in lines:
        if line == "BEGIN:VEVENT":
            if current is not None:
                raise ValueError("Nested event")
            current = {}
        elif line == "END:VEVENT":
            if current is None:
                raise ValueError("Unmatched event close")
            blocks.append(current)
            current = None
        elif current is not None:
            key, sep, value = line.partition(":")
            p_name, _, params = key.partition(";")
            if sep:
                current.setdefault(p_name.upper(), []).append((params, value))
    if current is not None:
        raise ValueError("Incomplete event")

    def single(row, key):
        values = row.get(key, ())
        if len(values) != 1:
            raise ValueError("Expected exactly one " + key)
        return values[0]

    zone = ZoneInfo(source["zone"])
    candidates, rejected = {}, 0
    cancelled = {val for row in blocks if any(value.upper() in ("CANCELLED", "TENTATIVE")
                 for _, value in row.get("STATUS", ())) for _, val in row.get("UID", ())}
    venue_match = re.compile(r"\b" + re.escape(source["city"]) + r"[\s,]+"
                             + source["state"] + r"(?:\s+\d{5}(?:-\d{4})?)?$", re.I)
    # Conflicting copies are withheld rather than trusting order in the feed.
    conflicts = set()
    for row in blocks:
        try:
            _, uid = single(row, "UID")
            if uid in cancelled:
                continue
            if not re.fullmatch(r"\d{1,15}", uid) or any(k in row for k in ("RRULE", "RDATE", "EXDATE", "RECURRENCE-ID", "DURATION")):
                raise ValueError("Recurrence needs an explicit occurrence")
            start = to_dt(*reversed(single(row, "DTSTART")), zone)
            end = to_dt(*reversed(single(row, "DTEND")), zone)
            if not now < end <= now + timedelta(days=days):
                continue
            if end <= start or end - start > timedelta(days=2):
                raise ValueError("Invalid event time window")
            venue = plain(single(row, "LOCATION")[1], 180)
            # A real street address is required for automatic review candidates.
            # City-only parade routes can still be independently verified by an editor.
            if not venue_match.search(venue) or not re.search(r"\b\d{1,6}\s+(?=[A-Za-z])", venue):
                raise ValueError("Address not confirmed within the municipality")
            url = event_url(row, source, uid)
            identifier = "citycal-" + sha256(url.encode()).hexdigest()[:20]
            event = {
                "id": identifier, "city": source["city"], "state": source["state"],
                "title": plain(single(row, "SUMMARY")[1], 140), "venue": venue,
                "startsAt": start.isoformat(), "endsAt": end.isoformat(),
                "timezone": source["zone"], "sourceUrl": url, "sourceLabel": source["label"],
            }
            if identifier in candidates and event != candidates[identifier]:
                conflicts.add(identifier)
            candidates[identifier] = event
        except (KeyError, ValueError):
            rejected += 1
    rejected += len(conflicts)
    return sorted((x for k, x in candidates.items() if k not in conflicts), key=lambda e: (e["startsAt"], e["id"])), rejected


def load_public_cities():
    manifest = json.loads(read_url(INDEX + "site-index/manifest.json", "application/json"))
    if manifest.get("schema") != 1 or not isinstance(manifest.get("states"), dict):
        raise ValueError("Invalid town index")
    towns = {}
    for state, expected in sorted(manifest["states"].items()):
        if not STATE.fullmatch(state) or type(expected) is not int or not 0 < expected <= 5000:
            raise ValueError("Invalid state shard")
        raw = json.loads(read_url(INDEX + f"site-index-state-{state.lower()}/manifest.json", "application/json"))
        if raw.get("schema") != 1 or raw.get("state") != state or not isinstance(raw.get("towns"), list):
            raise ValueError("Mismatched town shard")
        if len(raw["towns"]) != expected:
            raise ValueError(f"Index changed during read: {state}; retry next run")
        for slug, name in raw["towns"]:
            if not SLUG.fullmatch(slug) or not isinstance(name, str) or not name.strip():
                raise ValueError("Invalid public town row")
            towns[(name.strip().casefold(), state)] = f"{slug}-{state.lower()}"
    return towns


def load_first_party_events(key, now, horizon):
    # Enforce anon/public credentials even if the repository is misconfigured.
    if not key:
        return None
    headers = {"apikey": key}
    if not key.startswith("sb_publishable_"):
        try:
            payload = key.split(".")[1]
            claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        except (IndexError, ValueError, TypeError):
            raise ValueError("Expected a Supabase anonymous or publishable key") from None
        if not isinstance(claims, dict) or claims.get("role") != "anon":
            raise ValueError("Non-anonymous credentials are not allowed")
        headers["Authorization"] = f"Bearer {key}"
    base = "https://jzciypbdqkuwrepbfipx.supabase.co/rest/v1/business_events"
    rows = []
    size = 500
    for offset in range(0, 5000, size):
        query = urlencode({"select": "city,state,starts_at,ends_at",
                           "status": "eq.published", "ends_at": f"gt.{now.isoformat()}",
                           "starts_at": f"lt.{horizon.isoformat()}",
                           "order": "starts_at.asc,id.asc", "limit": size, "offset": offset})
        batch = json.loads(read_url(f"{base}?{query}", "application/json", headers=headers))
        if not isinstance(batch, list) or len(batch) > size:
            raise ValueError("Unexpected public events result")
        rows.extend({"city": r["city"], "state": r["state"],
                     "startsAt": r["starts_at"], "endsAt": r["ends_at"]}
                    for r in batch if isinstance(r.get("city"), str) and isinstance(r.get("state"), str))
        if len(batch) < size:
            return rows
    raise ValueError("Public events query exceeded safe pagination bound")


def counts(rows, towns, now, horizon):
    results = {}
    for row in rows:
        key = (row["city"].strip().casefold(), row["state"].upper())
        if (key in towns and datetime.fromisoformat(row["endsAt"]) > now
                and datetime.fromisoformat(row["startsAt"]) < horizon):
            results[key] = results.get(key, 0) + 1
    return results


def run(now, out, include_candidates=False):
    source_errors = []
    candidates = {}
    for source in SOURCES:
        try:
            rows, rejected = parse_ical(read_url(source["url"], "text/calendar"), source, now)
            for row in rows:
                candidates[row["id"]] = row
            print(f"{source['label']}: {len(rows)} review candidates, {rejected} rejected")
        except Exception as error:
            source_errors.append({"source": source["label"], "error": type(error).__name__})
    try:
        towns = load_public_cities()
        index_available = True
    except (OSError, ValueError, KeyError, TypeError) as error:
        source_errors.append({"source": "Beezio public town index", "error": type(error).__name__})
        towns = {}
        index_available = False
    data = ROOT / "project" / "project"
    specials = json.loads((data / "public/data/local-specials.json").read_text())["offers"]
    events = json.loads((data / "src/data/editorial-local-events.json").read_text())["events"]
    already_reviewed = {row["id"] for row in events}
    fresh_candidates = [row for row in candidates.values() if row["id"] not in already_reviewed]
    horizon = now + timedelta(days=7)
    d = counts(specials, towns, now, horizon)
    e = counts(events, towns, now, horizon)
    c = counts(fresh_candidates, towns, now, horizon)
    first_party = None
    try:
        if index_available:
            owner_events = load_first_party_events(os.getenv("DIRECTORY_SUPABASE_ANON_KEY"), now, horizon)
            if owner_events is not None:
                first_party = counts(owner_events, towns, now, horizon)
    except (OSError, ValueError, KeyError, TypeError) as error:
        source_errors.append({"source": "Beezio published business events", "error": type(error).__name__})
    coverage = [{"town": slug, "specialWindows": d.get(key, 0), "editorialEvents": e.get(key, 0),
                 "publishedBusinessEvents": first_party.get(key, 0) if first_party is not None else None,
                 "newEventCandidates": c.get(key, 0)} for key, slug in sorted(towns.items())]
    report = {"version": 1, "checkedAt": now.isoformat(), "readOnly": True,
              "sourceErrors": source_errors, "coverage": coverage, "townIndexAvailable": index_available,
              "businessEventCountsAvailable": first_party is not None}
    if include_candidates:
        report["candidates"] = [row for row in fresh_candidates
                                if (row["city"].casefold(), row["state"]) in towns]
    out.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
    print(f"Town index status: {'available' if index_available else 'unavailable; coverage not measured'}.")
    print(f"Checked {len(coverage)} published cities; {len(d)} with specials, {len(e)} with reviewed editorial events in the next week.")
    print(f"{len(fresh_candidates)} candidates; {len(source_errors)} unavailable sources. No content published.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--local-candidates", action="store_true", help="Local private review only; never upload to public artifacts")
    args = parser.parse_args()
    run(datetime.now(timezone.utc), args.output, args.local_candidates)
