"""Fetch bounded, short-lived event previews during a town snapshot build."""

import json
import math
import re
from datetime import date, datetime, time, timedelta, timezone
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qsl, urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

ENDPOINT = "https://app.ticketmaster.com/discovery/v2/events.json"
EVENT_LIMIT = 20
MAX_RESPONSE_BYTES = 2_000_000
EVENT_TTL = timedelta(hours=24)
SEARCH_WINDOW = timedelta(days=60)


class TicketmasterError(RuntimeError):
    """Build-safe message; never include the authenticated URL or raw response."""


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        # The API key is a query param. Do not carry it to any redirected location.
        return None


def _api_search(api_key, lat, lon, radius, now, horizon):
    params = {
        "apikey": api_key,
        "latlong": f"{lat:.6f},{lon:.6f}",
        "radius": radius,
        "unit": "miles",
        "countryCode": "US",
        "startDateTime": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "endDateTime": horizon.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "includeTBA": "no",
        "includeTBD": "no",
        "includeTest": "no",
        "sort": "date,asc",
        "size": EVENT_LIMIT,
    }
    req = Request(ENDPOINT + "?" + urlencode(params), headers={
        "Accept": "application/json",
        "User-Agent": "BeezioDirectory/1.0 (+https://beezio.co)",
    })
    try:
        with build_opener(_NoRedirect()).open(req, timeout=15) as response:
            raw = response.read(MAX_RESPONSE_BYTES + 1)
        if len(raw) > MAX_RESPONSE_BYTES:
            raise TicketmasterError("Ticketmaster event response exceeded the expected size")
        payload = json.loads(raw)
    except HTTPError as error:
        raise TicketmasterError(f"Ticketmaster request failed (HTTP {error.code})") from None
    except (URLError, OSError, HTTPException):
        raise TicketmasterError("Ticketmaster request timed out or could not connect") from None
    except ValueError:
        raise TicketmasterError("Ticketmaster returned invalid JSON") from None
    if not isinstance(payload, dict) or payload.get("fault") or payload.get("errors"):
        raise TicketmasterError("Ticketmaster returned an invalid event response")
    embedded = payload.get("_embedded", {})
    events = embedded.get("events", []) if isinstance(embedded, dict) else None
    if not isinstance(events, list):
        raise TicketmasterError("Ticketmaster returned an invalid event list")
    return events


def _dict(value):
    return value if isinstance(value, dict) else {}


def _text(value, limit=240):
    if not isinstance(value, str):
        return ""
    value = value.encode("utf-8", errors="replace").decode("utf-8")
    return " ".join("".join(char for char in value if char.isprintable() or char.isspace()).split())[:limit]


def _https(value):
    if not isinstance(value, str) or len(value) > 2048 or any(not char.isprintable() or char.isspace() for char in value):
        return ""
    try:
        url = urlsplit(value)
        if (url.scheme != "https" or not url.hostname or url.username or url.password
                or url.port not in (443, None) or "\\" in value):
            return ""
        if any(key.lower() in {"apikey", "api_key"} for key, _ in parse_qsl(url.query)):
            return ""
        return value
    except ValueError:
        return ""


def _event_datetime(raw, local_date, local_time, zone):
    if isinstance(raw, str):
        try:
            value = datetime.fromisoformat(raw)
            if value.tzinfo:
                return value.astimezone(timezone.utc)
        except ValueError:
            pass
    if local_time and isinstance(zone, str):
        try:
            return datetime.combine(local_date, local_time, ZoneInfo(zone)).astimezone(timezone.utc)
        except (ValueError, ZoneInfoNotFoundError):
            pass
    return None


def _image(images):
    if not isinstance(images, list):
        return ""
    options = []
    for raw in images:
        image = _dict(raw)
        url = _https(image.get("url"))
        width = image.get("width")
        if url and not image.get("fallback"):
            options.append((image.get("ratio") == "16_9", abs((width if isinstance(width, int) else 0) - 640), url))
    return min(options, key=lambda value: (not value[0], value[1]))[2] if options else ""


def _normalize(event, now, horizon):
    event = _dict(event)
    event_id = _text(event.get("id"), 100)
    title = _text(event.get("name"))
    info_url = _https(event.get("url"))
    if not title or not info_url or not re.fullmatch(r"[A-Za-z0-9_-]+", event_id):
        return None
    dates = _dict(event.get("dates"))
    if _dict(dates.get("status")).get("code") in ("cancelled", "canceled", "postponed", "rescheduled"):
        return None
    start = _dict(dates.get("start"))
    if start.get("dateTBD") or start.get("dateTBA"):
        return None
    try:
        local_date = date.fromisoformat(start.get("localDate") or "")
    except (TypeError, ValueError):
        return None
    local_time = None
    if not start.get("timeTBA"):
        try:
            value = time.fromisoformat(start.get("localTime") or "")
            if value.tzinfo is None:
                local_time = value
        except (TypeError, ValueError):
            pass
    venues = _dict(event.get("_embedded")).get("venues")
    if not isinstance(venues, list) or not venues:
        return None
    venue = _dict(venues[0])
    venue_name = _text(venue.get("name"))
    city = _text(_dict(venue.get("city")).get("name"))
    state = _text(_dict(venue.get("state")).get("stateCode"), 2).upper()
    if not venue_name or not city:
        return None
    if not re.fullmatch(r"[A-Z]{2}", state):
        state = ""
    # Do not turn a tentative/missing time into midnight. The ISO date alone is valid.
    starts_at = None if start.get("timeTBA") else _event_datetime(
        start.get("dateTime"), local_date, local_time, dates.get("timezone", venue.get("timezone"))
    )
    if starts_at is not None:
        if not now <= starts_at <= horizon:
            return None
    elif not now.date() <= local_date <= horizon.date():
        return None
    return {
        "id": event_id,
        "title": title,
        "start_datetime": starts_at.isoformat(timespec="seconds") if starts_at else None,
        "local_date": local_date.isoformat(),
        "local_time": local_time.isoformat(timespec="seconds") if local_time else None,
        "venue": venue_name,
        "city": city,
        "state": state,
        "street_address": _text(_dict(venue.get("address")).get("line1")),
        "postal_code": _text(venue.get("postalCode"), 16),
        "image_url": _image(event.get("images")),
        "info_url": info_url,
    }


def fetch_town_events(market, api_key, *, now=None):
    """Return a short-lived static preview or raise a sanitized TicketmasterError."""
    if not isinstance(api_key, str) or not api_key.strip():
        raise TicketmasterError("TICKETMASTER_API_KEY is not configured")
    now = (now or datetime.now(timezone.utc)).astimezone(timezone.utc).replace(microsecond=0)
    horizon = now + SEARCH_WINDOW
    try:
        lat = float(market["point"]["lat"])
        lon = float(market["point"]["lon"])
        if not (math.isfinite(lat) and math.isfinite(lon) and abs(lat) <= 90 and abs(lon) <= 180):
            raise ValueError()
    except (KeyError, ValueError, TypeError, OverflowError):
        raise TicketmasterError("Town has no valid center for an event search") from None
    events = {}

    def search(radius):
        for row in _api_search(api_key.strip(), lat, lon, radius, now, horizon):
            card = _normalize(row, now, horizon)
            if card:
                events.setdefault(card["id"], card)

    radius = 20
    search(radius)
    if len(events) < 3:
        radius = 45
        search(radius)
    cards = sorted(events.values(), key=lambda card: (
        card["local_date"], card["local_time"] or "24:00:00", card["id"]
    ))[:EVENT_LIMIT]
    return {
        "radius_miles": radius,
        "fetched_at": now.isoformat(timespec="seconds"),
        "expires_at": (now + EVENT_TTL).isoformat(timespec="seconds"),
        "events": cards,
    }
