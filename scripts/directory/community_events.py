"""Build-time events from public Beezio submissions and explicitly approved town feeds."""

import hashlib
import ipaddress
import json
import re
import socket
from http.client import HTTPSConnection
import xml.etree.ElementTree as ET
from contextlib import closing
from datetime import date, datetime, timedelta, timezone
from urllib.parse import parse_qsl, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from pathlib import Path

DEFAULT_FEEDS = Path(__file__).with_name("town_feeds.json")
EVENT_TTL = timedelta(hours=24)
SEARCH_WINDOW = timedelta(days=60)
MAX_EVENTS = 20
MAX_RECORDS = 1000
MAX_FEEDS = 3
MAX_FEED_BYTES = 1_000_000
MAX_CONFIG_BYTES = 64_000
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{2}")
UUID = re.compile(r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}")
HOST = re.compile(r"[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z][a-z0-9-]*", re.I)
SECRET_KEYS = re.compile(r"(^|[_-])(?:access[_-]?token|token|api[_-]?key|key|secret|signature|sig|password|auth|authorization|credential)($|[_-])", re.I)


class CommunityEventError(RuntimeError):
    """Safe build error; do not include feed URLs, headers or response bodies."""


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _text(value, length=240):
    if not isinstance(value, str):
        return ""
    return " ".join("".join(c for c in value if c.isprintable() or c.isspace()).split())[:length]


def _url(value, *, feed=False):
    if not isinstance(value, str) or len(value) > 2048 or any(
        c.isspace() or not c.isprintable() or c == "\\" for c in value
    ):
        return ""
    try:
        url = urlsplit(value)
        host = url.hostname or ""
        if (url.scheme != "https" or not HOST.fullmatch(host) or url.username is not None
                or url.password is not None or url.port not in (None, 443)):
            return ""
        try:
            ipaddress.ip_address(host)
            return ""
        except ValueError:
            pass
        if host.endswith((".internal", ".local", ".localhost", ".test", ".invalid", ".home", ".lan")):
            return ""
        if feed and (url.query or url.fragment):
            # No query-string credentials, redirects, or dynamic configuration.
            return ""
        if any(SECRET_KEYS.search(key) for key, _ in parse_qsl(url.query, max_num_fields=100)):
            return ""
        return value
    except ValueError:
        return ""


def _bounded_read(path, maximum):
    with path.open("rb") as stream:
        data = stream.read(maximum + 1)
    if len(data) > maximum:
        raise CommunityEventError("Town feed configuration exceeds the size limit")
    return data


def _public_addresses(host):
    answers = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    addresses = set()
    for family, _, _, _, endpoint in answers:
        if family not in (socket.AF_INET, socket.AF_INET6):
            continue
        ip = ipaddress.ip_address(endpoint[0])
        effective = (ip.ipv4_mapped or ip) if isinstance(ip, ipaddress.IPv6Address) else ip
        if (not effective.is_global or effective.is_multicast or effective.is_reserved
                or isinstance(effective, ipaddress.IPv6Address) and (
                    effective not in ipaddress.ip_network("2000::/3")
                    or effective.sixtofour or effective.teredo
                )):
            raise CommunityEventError("Approved calendar must resolve only to public network addresses")
        addresses.add(str(ip))
    if not addresses:
        raise CommunityEventError("Approved calendar has no public network address")
    return sorted(addresses)


class _PinnedHttpsConnection(HTTPSConnection):
    def __init__(self, host, address):
        super().__init__(host, 443, timeout=8)
        self.address = address

    def connect(self):
        # Connect only to the vetted literal, preserving certificate and SNI validation
        # against the exact approved DNS hostname. There is no second DNS lookup.
        peer = socket.create_connection((self.address, 443), timeout=self.timeout)
        try:
            self.sock = self._context.wrap_socket(peer, server_hostname=self.host)
        except BaseException:
            peer.close()
            raise


def _read_approved_feed(url):
    url = urlsplit(url)
    for address in _public_addresses(url.hostname)[:2]:
        try:
            with closing(_PinnedHttpsConnection(url.hostname, address)) as conn:
                conn.request("GET", url.path or "/", headers={
                    "User-Agent": "BeezioDirectory/1.0 (+https://beezio.co)", "Accept": "*/*",
                })
                with conn.getresponse() as response:
                    if response.status != 200:
                        raise CommunityEventError("Approved calendar did not return an HTTP success")
                    return response.read(MAX_FEED_BYTES + 1)
        except (OSError, TimeoutError):
            continue
    raise CommunityEventError("Approved calendar network destination could not be read")


def _request(url, *, body=None, headers=None, approved_feed=False):
    common = {"User-Agent": "BeezioDirectory/1.0 (+https://beezio.co)", "Accept": "*/*"}
    try:
        if approved_feed:
            data = _read_approved_feed(url)
        else:
            req = Request(url, data=body, headers={**common, **(headers or {})})
            with build_opener(_NoRedirect()).open(req, timeout=12) as response:
                data = response.read(MAX_FEED_BYTES + 1)
        if len(data) > MAX_FEED_BYTES:
            raise CommunityEventError("Community event source exceeded the size limit")
        return data
    except CommunityEventError:
        raise
    except Exception:
        # urllib errors can include authenticated request details or a signed path.
        raise CommunityEventError("Community event source could not be read") from None


def _zone(name):
    if not isinstance(name, str) or len(name) > 80 or not re.fullmatch(r"[A-Za-z0-9_+/-]+", name):
        return None
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        return None


def _config(path, slug):
    try:
        config = json.loads(_bounded_read(path, MAX_CONFIG_BYTES))
    except (ValueError, OSError):
        raise CommunityEventError("Town feed configuration is invalid") from None
    if not isinstance(config, dict) or config.get("version") != 1 or not isinstance(config.get("towns"), dict):
        raise CommunityEventError("Town feed configuration is invalid")
    current = config["towns"].get(slug, {})
    if not isinstance(current, dict):
        raise CommunityEventError("Town feed configuration is invalid")
    zone = _zone(current.get("time_zone"))
    if current.get("time_zone") and not zone:
        raise CommunityEventError("Town feed time zone is invalid")
    feeds = current.get("feeds", [])
    if not isinstance(feeds, list) or len(feeds) > MAX_FEEDS:
        raise CommunityEventError("Town feed configuration exceeds the source limit")
    approved = []
    for feed in feeds:
        if not isinstance(feed, dict) or feed.get("format") not in ("rss", "ics") or feed.get("scope") != "town":
            raise CommunityEventError("Each feed must be approved for the exact town")
        url = _url(feed.get("url"), feed=True)
        label = _text(feed.get("name"), 80)
        if not url or not label:
            raise CommunityEventError("Approved feeds require a label and a credential-free HTTPS URL")
        approved.append((label, url, feed["format"]))
    return zone, approved


def _parse_date(value, *, zone=None):
    if not isinstance(value, str):
        return None
    value = value.strip()
    try:
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}|\d{8}", value):
            return date.fromisoformat(value)
        if re.fullmatch(r"\d{8}T\d{6}Z?", value):
            if value.endswith("Z"):
                result = datetime.strptime(value, "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)
            else:
                result = datetime.strptime(value, "%Y%m%dT%H%M%S")
        elif re.fullmatch(r"\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})?", value):
            result = datetime.fromisoformat(value.replace("Z", "+00:00"))
        else:
            return None
    except (ValueError, OverflowError):
        return None
    if result.tzinfo:
        return result.astimezone(zone) if zone else result
    if zone:
        # Reject ambiguous/nonexistent local times rather than invent an offset.
        first, second = result.replace(tzinfo=zone, fold=0), result.replace(tzinfo=zone, fold=1)
        if first.utcoffset() == second.utcoffset():
            return first
    return None


def _event(title, when, venue, city, state, source, now, *, image="", info="", postal="", address=""):
    title, venue = _text(title), _text(venue)
    if not title or not venue or when is None:
        return None
    horizon = now + SEARCH_WINDOW
    if isinstance(when, datetime):
        if not now <= when <= horizon:
            return None
        utc = when.astimezone(timezone.utc).isoformat(timespec="seconds")
        day, local = when.date().isoformat(), when.time().isoformat(timespec="seconds")
        zone = getattr(when.tzinfo, "key", None) or str(when.tzinfo)
    else:
        if not now.date() <= when <= horizon.date():
            return None
        day, local, utc, zone = when.isoformat(), None, None, None
    signature = "\x1f".join((title.casefold(), utc or day, venue.casefold(), city.casefold(), state))
    return {
        "id": "event-" + hashlib.sha256(signature.encode()).hexdigest()[:20],
        "title": title, "venue": venue, "start_datetime": utc, "local_date": day, "local_time": local,
        "time_zone": zone, "city": city, "state": state, "source": source,
        "street_address": _text(address), "postal_code": _text(postal, 16),
        "image_url": _url(image), "info_url": _url(info),
    }


def _publisher_events(storage, city, state, now, zone):
    if not storage:
        return []
    body = json.dumps({
        "town_city": city, "town_state": state,
        "window_start": now.isoformat(), "window_end": (now + SEARCH_WINDOW).isoformat(),
    }).encode()
    data = _request(storage.base + "/rest/v1/rpc/directory_publishable_community_events", body=body,
                    headers={**storage.headers, "Content-Type": "application/json", "Accept": "application/json"})
    try:
        rows = json.loads(data)
    except ValueError:
        raise CommunityEventError("Beezio community events returned invalid JSON") from None
    if not isinstance(rows, list):
        raise CommunityEventError("Beezio community events returned an invalid list")
    events = []
    for row in rows[:MAX_RECORDS]:
        if not isinstance(row, dict) or not isinstance(row.get("id"), str) or not UUID.fullmatch(row["id"]):
            continue
        info_url = _url(row.get("event_url")) or f'https://beezio.co/events/{row["id"]}'
        event = _event(row.get("title"), _parse_date(row.get("starts_at"), zone=zone),
                       row.get("venue") or city, city, state, "Community submission", now,
                       info=info_url, image=row.get("image_url"), postal=row.get("zip"))
        if event:
            events.append(event)
    return events


def _xml_tag(tag):
    name = tag.rsplit("}", 1)[-1].lower()
    return re.sub(r"[^a-z0-9]", "", name)


def _rss(raw, source, feed_url, city, state, now, zone):
    text = raw.decode("utf-8-sig")
    if "\x00" in text or re.search(r"<!\s*(?:DOCTYPE|ENTITY)\b", text, re.I):
        raise CommunityEventError("XML declarations with entities are not allowed in town feeds")
    root = ET.fromstring(text)
    source_site = "https://" + urlsplit(feed_url).hostname + "/"
    for idx, item in enumerate(element for element in root.iter() if _xml_tag(element.tag) in ("item", "entry")):
        if idx >= MAX_RECORDS:
            break
        fields = {}
        for element in item.iter():
            key = _xml_tag(element.tag)
            value = element.text or element.get("href", "")
            if value and key not in fields:
                fields[key] = value
            if key in ("thumbnail", "enclosure") and element.get("type", "image/").startswith("image/"):
                fields.setdefault("image", element.get("url", ""))
        # pubDate, updated, published and content:encoded dates describe articles, not events.
        explicit_city = _text(fields.get("city") or fields.get("eventcity") or fields.get("addresslocality"))
        explicit_state = _text(fields.get("state") or fields.get("eventstate") or fields.get("addressregion"))
        if (explicit_city and explicit_city.casefold() != city.casefold()) or (explicit_state and explicit_state.upper() != state):
            continue
        start = next((fields[k] for k in ("eventstart", "eventstartdate", "eventstartdatetime",
                                         "startdate", "startdatetime", "dtstart") if k in fields), None)
        event = _event(fields.get("title"), _parse_date(start, zone=zone),
                       fields.get("venue") or fields.get("location") or city, city, state, source, now,
                       info=_url(fields.get("link")) or source_site, image=fields.get("image", ""),
                       address=fields.get("streetaddress", ""), postal=fields.get("postalcode", ""))
        if event:
            yield event


def _unfold(text):
    return re.sub(r"\r?\n[ \t]", "", text).splitlines()


def _ical_unescape(value):
    return re.sub(r"\\([nN,;\\])", lambda m: "\n" if m[1].lower() == "n" else m[1], value)


def _ics(raw, source, feed_url, city, state, now, zone):
    text = raw.decode("utf-8-sig")
    source_site = "https://" + urlsplit(feed_url).hostname + "/"
    fields = None
    nested = 0
    count = 0
    for raw_line in _unfold(text):
        if len(raw_line) > 4000 or ":" not in raw_line:
            continue
        raw_name, value = raw_line.split(":", 1)
        name, *_ = raw_name.upper().split(";", 1)
        if name == "BEGIN" and value.upper() == "VEVENT":
            fields, nested = {}, 0
        elif fields is not None:
            if name == "END" and value.upper() == "VEVENT":
                count += 1
                if count > MAX_RECORDS:
                    break
                if fields.get("STATUS", ("", ""))[0].upper() != "CANCELLED" and "DTSTART" in fields:
                    start, params = fields["DTSTART"]
                    tzid = re.search(r'(?:^|;)TZID="?([A-Za-z0-9_+/-]+)"?(?:;|$)', params, flags=re.I)
                    event_zone = _zone(tzid[1]) if tzid else zone
                    event = _event(fields.get("SUMMARY", ("", ""))[0], _parse_date(start, zone=event_zone),
                                   fields.get("LOCATION", ("", ""))[0] or city,
                                   city, state, source, now,
                                   info=_url(fields.get("URL", ("", ""))[0]) or source_site,
                                   image=fields.get("IMAGE", ("", ""))[0])
                    if event:
                        yield event
                fields = None
            elif name == "BEGIN":
                nested += 1
            elif name == "END":
                nested = max(0, nested - 1)
            elif not nested and name in ("DTSTART", "SUMMARY", "LOCATION", "URL", "STATUS", "IMAGE"):
                fields.setdefault(name, (_ical_unescape(value), raw_name))


def fetch_town_events(market, storage=None, *, now=None, feeds_path=None):
    """Collect static rows for one exact town. Nothing is fetched at page runtime."""
    city = _text(market.get("name"), 100)
    state = _text(market.get("state"), 2).upper()
    slug = market.get("slug")
    if not city or not isinstance(slug, str) or not SLUG.fullmatch(slug) or not re.fullmatch(r"[A-Z]{2}", state):
        raise CommunityEventError("Invalid town for event discovery")
    now = (now or datetime.now(timezone.utc)).astimezone(timezone.utc).replace(microsecond=0)
    zone, feeds = _config(Path(feeds_path) if feeds_path is not None else DEFAULT_FEEDS, slug)
    cards = {}
    try:
        for event in _publisher_events(storage, city, state, now, zone):
            cards.setdefault(event["id"], event)
    except CommunityEventError:
        print(f"::warning::{slug}: Beezio community events are temporarily unavailable", flush=True)
    for source, url, kind in feeds:
        try:
            parser = _rss if kind == "rss" else _ics
            for event in parser(_request(url, approved_feed=True), source, url, city, state, now, zone):
                cards.setdefault(event["id"], event)
        except (ValueError, ET.ParseError, CommunityEventError):
            print(f"::warning::{slug}: an approved {kind.upper()} calendar could not be read", flush=True)
    return {
        "events": sorted(cards.values(), key=lambda row: (row["local_date"], row["local_time"] or "24:00:00",
                                                          row["title"], row["id"]))[:MAX_EVENTS],
        "fetched_at": now.isoformat(timespec="seconds"),
        "expires_at": (now + EVENT_TTL).isoformat(timespec="seconds"),
    }
