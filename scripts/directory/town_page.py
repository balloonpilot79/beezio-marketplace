"""Build a lightweight, public HTML town guide from trusted snapshot locations."""
from collections import defaultdict
from html import escape
import json
import re
from urllib.parse import urlencode, urlsplit

ORIGIN = "https://beezio.co"
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{2}")
OSM_ID = re.compile(r"(?:node|way|relation)-[1-9][0-9]*")
CATEGORY_LABELS = {
    "restaurants": "Restaurants", "retail": "Retail stores", "services": "Local services",
    "automotive": "Automotive", "vehicles": "Vehicle dealerships", "real-estate": "Real estate",
    "things-to-do": "Things to Do", "lodging": "Lodging",
}
BUSINESS_TYPES = {"restaurants": "FoodEstablishment", "retail": "Store", "automotive": "AutomotiveBusiness",
                  "vehicles": "AutoDealer", "real-estate": "RealEstateAgent", "lodging": "LodgingBusiness"}
CSS = """*{box-sizing:border-box}body{margin:0;background:#faf9f5;color:#17202d;font:16px/1.55 system-ui,sans-serif}
main,footer{max-width:72rem;margin:auto;padding:1rem}a{color:#694900}a:hover{text-decoration:none}a:focus-visible{outline:3px solid #8f5b00;outline-offset:3px}h1,h2,h3,p{margin:0 0 .55em}h1{line-height:1.12;font-size:clamp(2rem,6vw,3.6rem)}h2{font-size:1.55rem}h3{font-size:1.05rem;overflow-wrap:anywhere}header,section{margin-bottom:1.8rem}.brand{font-weight:800}.kicker,.credit{color:#495364;font-size:.9rem}.links{display:flex;flex-wrap:wrap;gap:.65rem 1rem;margin-top:.8rem}.links a{padding:.25rem 0}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr));gap:.8rem;padding:0;list-style:none}.card,.cta{border:1px solid #d8d6ce;border-radius:.75rem;background:white;padding:1rem;min-width:0}.card img{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:.45rem;margin-bottom:.65rem}.cta{background:#ffefbb}.promoter{margin:1rem 0;text-align:center;padding:1.25rem}.promoter p{max-width:38rem;margin:.65rem auto}.promoter .promoter-label{font-weight:700}.promoter .promoter-actions{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:.4rem 1rem}.promoter .promoter-signup{background:#2d240c;color:#fff;border-radius:.45rem;padding:.7rem 1rem;text-decoration:none}.promoter .promoter-signup:hover,.promoter .promoter-signup:focus-visible{background:#111}.venues{margin:1.25rem 0}.action{display:inline-block;font-weight:700;padding:.45rem 0}.attribution{margin-top:1rem;color:#495364}"""


def clean(value, default=""):
    return value.strip() if isinstance(value, str) and value.strip() else default


def web_url(value, *, https_only=False):
    if not isinstance(value, str) or not value or any(ch.isspace() or ord(ch) < 32 for ch in value):
        return None
    try:
        url = urlsplit(value)
        if (url.scheme in ({"https"} if https_only else {"http", "https"})
                and url.hostname and not url.username and not url.password and "\\" not in value):
            return value
    except ValueError:
        pass
    return None


def safe_store_path(value):
    return value if isinstance(value, str) and re.fullmatch(r"/(?:store|stores)/[A-Za-z0-9_-]+", value) else None


def postal(city, state, street=None, zip_code=None):
    parts = {"@type": "PostalAddress", "addressCountry": "US"}
    for key, value in (("addressLocality", city), ("addressRegion", state),
                       ("streetAddress", street), ("postalCode", zip_code)):
        if clean(value):
            parts[key] = clean(value)
    return parts


def jsonld(graph):
    # JSON escaping plus HTML raw-script boundary protection.
    return json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=True,
                      separators=(",", ":")).replace("<", r"\u003c").replace(">", r"\u003e").replace("&", r"\u0026")


def claim_locations(artifacts):
    refs = defaultdict(list)
    for key, payload in sorted(artifacts.items()):
        path = re.fullmatch(r"[a-f0-9]{24}/([a-z-]+)/([1-9][0-9]*)\.json", key)
        if not path or path[1] not in CATEGORY_LABELS:
            continue
        for card in json.loads(payload):
            refs[card["id"]].append((path[1], int(path[2])))
    return refs


def listing_cards(market, records, artifacts, claimed):
    refs = claim_locations(artifacts)
    # Interleave categories so a large city doesn't get only the first category alphabetical.
    by_category = defaultdict(list)
    for row in records:
        row_refs = refs.get(row.get("id"), [])
        if row_refs:
            by_category[row_refs[0][0]].append((row, row_refs[0]))
    cards, graph = [], []
    for index in range(max(map(len, by_category.values()), default=0)):
        for rows in by_category.values():
            if index >= len(rows):
                continue
            (row, (category, page)) = rows[index]
            osmid = row["id"]
            if not OSM_ID.fullmatch(osmid):
                continue
            name = escape(row["name"])
            address = row.get("address") or {}
            street = clean(address.get("line1"))
            website = web_url(row.get("website"))
            phone = clean(row.get("phone"))
            phone_number = re.sub(r"[^0-9+]", "", phone)
            store = safe_store_path(claimed.get(osmid))
            if osmid in claimed:
                action = f'<a class="action" href="{escape(store)}">Visit business profile</a>' if store else ""
            else:
                claim = "/business/claim?" + urlencode({"market": market["slug"], "listing": osmid,
                                                        "category": category, "page": page})
                action = f'<a class="action" href="{escape(claim)}" aria-label="Claim this business: {name}">Claim This Business</a>'
            public_links = []
            if website:
                public_links.append(f'<a href="{escape(website)}" rel="nofollow">Website</a>')
            if re.fullmatch(r"\+?[0-9]{7,15}", phone_number):
                public_links.append(f'<a href="tel:{phone_number}">Call</a>')
            street_html = f"<p>{escape(street)}</p>" if street else ""
            cards.append(f'<li class="card" id="{osmid}"><h3>{name}</h3><p>{CATEGORY_LABELS[category]}</p>'
                         f'{street_html}<div class="links">{" ".join(public_links)} {action}</div></li>')
            # Recreation can include parks and public attractions, not necessarily businesses.
            business_category = next((c for c, _ in refs[osmid] if c != "things-to-do"), None)
            if business_category:
                entity = {"@type": BUSINESS_TYPES.get(business_category, "LocalBusiness"),
                          "@id": f"{ORIGIN}/towns/{market['slug']}#{osmid}", "name": row["name"],
                          "address": postal(market["name"], market["state"], street, address.get("postal_code"))}
                if store or website:
                    entity["url"] = ORIGIN + store if store else website
                if re.fullmatch(r"\+?[0-9]{7,15}", phone_number):
                    entity["telephone"] = phone
                graph.append(entity)
            if len(cards) == 12:
                return cards, graph
    return cards, graph


def event_cards(event_data):
    cards, graph = [], []
    for event in event_data.get("events", [])[:20]:
        title = clean(event.get("title"))
        venue = clean(event.get("venue"))
        city = clean(event.get("city"))
        state = clean(event.get("state"))
        local_date = clean(event.get("local_date"))
        local_time = clean(event.get("local_time"))
        start = clean(event.get("start_datetime"), local_date)
        if not title or not venue or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", local_date):
            continue
        info = web_url(event.get("info_url"), https_only=True)
        image = web_url(event.get("image_url"), https_only=True)
        art = (f'<img src="{escape(image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' if image else "")
        link = (f'<a class="action" href="{escape(info)}" rel="nofollow noreferrer">Event details</a>' if info else "")
        source = clean(event.get("source"))
        credit = f'<p class="credit">Source: {escape(source)}</p>' if source else ""
        where = " · ".join(part for part in (venue, ", ".join(filter(None, (city, state)))) if part)
        if re.fullmatch(r"\d{2}:\d{2}(?::\d{2})?", local_time):
            hour, minute = map(int, local_time.split(":")[:2])
            zone = clean(event.get("time_zone"))
            suffix = f" {zone}" if zone.startswith("UTC") else ""
            local_time = f' at {hour % 12 or 12}:{minute:02d} {"PM" if hour >= 12 else "AM"}{suffix}'
        else:
            local_time = ""
        cards.append(f'<li class="card">{art}<h3>{escape(title)}</h3><p><time datetime="{escape(start)}">'
                     f'{escape(local_date + local_time)}</time></p><p>{escape(where)}</p>{credit}{link}</li>')
        item = {"@type": "Event", "name": title, "startDate": start,
                "location": {"@type": "Place", "name": venue,
                             "address": postal(city, state, event.get("street_address"), event.get("postal_code"))}}
        if info:
            item["url"] = info
        if image:
            item["image"] = image
        graph.append(item)
    return cards, graph


def venue_cards(venues):
    """Show mapped places to visit as evergreen listings, never as dated events."""
    cards = []
    seen = set()
    for venue in venues:
        name = clean(venue.get("name"))
        if not name or name.casefold() in seen:
            continue
        seen.add(name.casefold())
        label = clean(venue.get("kind"), clean(venue.get("category"), "Local venue"))
        label = CATEGORY_LABELS.get(label, label.replace("_", " ").replace("-", " ").capitalize())
        address = venue.get("address") or {}
        street = clean(address.get("line1")) if isinstance(address, dict) else clean(address)
        website = web_url(venue.get("website")) or web_url(venue.get("source_url"), https_only=True)
        link = f'<a class="action" href="{escape(website)}" rel="nofollow noreferrer">Venue information</a>' if website else ""
        street_html = f"<p>{escape(street)}</p>" if street else ""
        cards.append(f'<li class="card"><h3>{escape(name)}</h3><p>{escape(label)}</p>{street_html}{link}</li>')
        if len(cards) >= 12:
            break
    return cards


def render_town_page(market, records, event_data, *, artifacts, claimed=None, venues=()):
    """Return render-ready HTML; passing no events produces its cache-safe fallback."""
    slug = market["slug"]
    if not isinstance(slug, str) or len(slug) > 100 or not SLUG.fullmatch(slug):
        raise ValueError("Invalid town slug")
    city, state = market["name"], market["state"]
    town = f"{city}, {state}"
    title = f"{town} Local Businesses & Events | Beezio"
    description = f"Discover local businesses and upcoming events in {town}. Shop local, sell everywhere with Beezio."
    canonical = f"{ORIGIN}/towns/{slug}"
    town_query = urlencode({"town": slug})
    promo = "/promote?" + town_query
    promoter_signup = "/promoters?" + town_query
    area = {"city": city, "state": state}
    town_home = "/?" + urlencode(area)
    directory = "/stores?" + urlencode({"scope": "local", **area})
    business_cards, businesses = listing_cards(market, records, artifacts, claimed or {})
    event_data = event_data or {}
    events_html, events = event_cards(event_data)
    event_heading = f"Events Near {town}" if event_data.get("radius_miles") == 45 else f"Upcoming Events Around {town}"
    event_section = (f'<h2 id="events-title">{escape(event_heading)}</h2><ul class="grid">{"".join(events_html)}</ul>'
                     '<p class="credit">Check event details with the organizer before making plans.</p>'
                     if events_html else '<h2 id="events-title">Events</h2><p>No upcoming events have been verified yet.</p>')
    venue_preview = venue_cards(venues) if len(events_html) < 3 else []
    venue_section = (f'<div class="venues" aria-labelledby="venues-title"><h3 id="venues-title">Things to Do &amp; Local Venues</h3>'
                     '<p>Browse real places to visit. These are venues, not scheduled events.</p>'
                     f'<ul class="grid">{"".join(venue_preview)}</ul></div>' if venue_preview else "")
    return f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(title)}</title><meta name="description" content="{escape(description)}">
<link rel="canonical" href="{canonical}"><meta property="og:title" content="{escape(title)}">
<meta property="og:description" content="{escape(description)}"><meta property="og:type" content="website">
<meta property="og:url" content="{canonical}"><meta name="twitter:card" content="summary">
<script type="application/ld+json">{jsonld([*businesses, *events])}</script><style>{CSS}</style>
</head><body><main>
<header><a class="brand" href="/">Beezio</a><p class="kicker">Shop Local, Sell Everywhere</p><h1>Explore {escape(town)}</h1>
<nav class="links" aria-label="Explore town"><a href="#events">Events</a><a href="#businesses">Businesses</a>
<a href="{escape(town_home)}">Shop and see community updates</a></nav></header>
<aside class="cta promoter" aria-labelledby="promoter-title">
<p class="promoter-label">Become a {escape(city)} Promoter</p><h2 id="promoter-title">Monetize Your Community</h2>
<p>Help local businesses get discovered on Beezio. It’s free to sign up, and you can earn referral commissions on qualifying marketplace sales.</p>
<div class="promoter-actions"><a class="action promoter-signup" href="{escape(promoter_signup)}#local-referrals">Sign Up to Become a Promoter</a>
<a class="action" href="{escape(promo)}#share">Get your promoter link and QR code</a></div></aside>
<section id="events" aria-labelledby="events-title">{event_section}{venue_section}
<div class="cta"><h3>Hosting a local event in {escape(city)}?</h3>
<a class="action" href="{escape(promo)}">Post it free &amp; earn as a Local Promoter</a></div></section>
<section id="businesses" aria-labelledby="businesses-title"><h2 id="businesses-title">Businesses in {escape(town)}</h2>
<ul class="grid">{"".join(business_cards)}</ul><a href="{escape(directory)}">Browse all local businesses</a>
<p class="attribution">Directory data &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.</p></section>
</main><footer><a href="/">Beezio Marketplace</a></footer></body></html>'''
