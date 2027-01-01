#!/usr/bin/env python3
"""Private advertiser UI QA. Run only against a localhost build + dedicated sandbox.
No production access, no payments, no automatic email, no fixture creation/cleanup.
A separate operator must seed/clean exact synthetic accounts and QA-only API.
"""
import json, os, re, sys
from datetime import date, timedelta
from urllib.parse import urlparse, quote
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get("BEEZIO_QA_LOCAL", "http://127.0.0.1:3182").rstrip("/")
QA = os.environ["BEEZIO_QA_SUPABASE_URL"].rstrip("/")
fixtures = json.loads(os.environ["BEEZIO_QA_IDENTITY_JSON"])
local = urlparse(BASE)
remote = urlparse(QA)
if local.scheme != "http" or local.hostname not in ("127.0.0.1", "localhost") or not local.port:
    sys.exit("Refusing non-loopback application.")
if remote.scheme != "https" or not re.fullmatch(r"[a-z0-9]{20}\.supabase\.co", remote.hostname or ""):
    sys.exit("Refusing invalid sandbox host.")
if os.environ.get("BEEZIO_QA_PROJECT_REF") != (remote.hostname or "").split(".")[0]:
    sys.exit("Expected explicit sandbox project reference.")
for name in ("seller_a", "seller_b", "admin", "buyer"):
    assert fixtures[name]["email"].endswith("@example.invalid"), "Synthetic account required."
    assert len(fixtures[name]["password"]) >= 12

def permit(route):
    request = route.request
    destination = urlparse(request.url)
    if (destination.scheme, destination.netloc) == (local.scheme, local.netloc):
        if request.method in ("GET", "HEAD") or destination.path == "/.netlify/functions/business-advertising-inquiries":
            return route.continue_()
    if (destination.scheme, destination.netloc) == (remote.scheme, remote.netloc):
        # Allow auth login, GET reads, and CORS; prevent all other mutations.
        if request.method in ("GET", "HEAD", "OPTIONS") or (request.method == "POST" and destination.path in ("/auth/v1/token", "/auth/v1/logout")):
            return route.continue_()
    return route.abort()

def login(browser, account, target):
    context = browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
    context.route("**/*", permit)
    page = context.new_page()
    page.goto(BASE + "/auth/login?audience=business&next=" + quote(target, safe=""), wait_until="domcontentloaded")
    page.get_by_label("Email", exact=True).fill(fixtures[account]["email"])
    page.get_by_label("Password", exact=True).fill(fixtures[account]["password"])
    with page.expect_response(lambda r: r.url.startswith(QA+"/auth/v1/token") and r.status == 200, timeout=45000):
        page.get_by_role("button", name="Sign In", exact=True).click()
    return context, page

def inquiry_form(page):
    expect(page.get_by_role("heading", name="New advertising inquiry")).to_be_visible(timeout=60000)
    expect(page.get_by_text("No inquiries submitted yet.")).to_be_visible(timeout=30000)

def submit(page, business, scope):
    page.locator("[name=business_name]").fill(business)
    page.locator("[name=scope]").select_option(scope)
    if scope != "national":
        page.locator("[name=state]").select_option("IA")
    if scope in ("town","radius"):
        page.locator("[name=city]").fill("Ankeny")
    if scope == "radius":
        page.locator("[name=radius_miles]").select_option("25")
    today = date.today()
    page.locator("[name=starts_on]").fill((today+timedelta(days=2)).isoformat())
    page.locator("[name=ends_on]").fill((today+timedelta(days=8)).isoformat())
    page.locator("[name=budget]").select_option("50_249")
    page.locator("[name=notes]").fill("Synthetic test only; do not contact or publish.")
    with page.expect_response(lambda r: "business-advertising-inquiries" in r.url and "action=submit" in r.url and r.request.method == "POST", timeout=30000) as result:
        page.get_by_role("button", name="Submit inquiry, no charge").click()
    assert result.value.status == 201
    expect(page.get_by_text("Your inquiry was received.", exact=False)).to_be_visible(timeout=30000)

with sync_playwright() as playwright:
    launch = {"headless": True}
    if os.environ.get("BEEZIO_QA_CHROMIUM"):
        launch["executable_path"] = os.environ["BEEZIO_QA_CHROMIUM"]
    browser = playwright.chromium.launch(**launch)
    try:
        anonymous = browser.new_context(service_workers="block")
        anonymous.route("**/*", permit)
        page = anonymous.new_page()
        page.goto(BASE+"/pricing")
        expect(page.get_by_role("heading", name="Advertise with Beezio")).to_be_visible(timeout=60000)
        expect(page.get_by_role("link", name="Create a free business account")).to_be_visible()
        expect(page.get_by_role("heading", name="New advertising inquiry")).to_have_count(0)
        anonymous.close()
        a, pa = login(browser, "seller_a", "/business/promotions")
        inquiry_form(pa)
        submit(pa, "Synthetic advertiser A", "radius")
        row_a = pa.locator("article").filter(has_text="Synthetic advertiser A")
        expect(row_a).to_contain_text("Received")
        expect(row_a).to_contain_text("25 miles")
        pa.reload()
        expect(row_a).to_contain_text("Received", timeout=30000)
        expect(row_a.get_by_text(fixtures["seller_a"]["email"], exact=False)).to_have_count(0)
        b, pb = login(browser, "seller_b", "/business/promotions")
        inquiry_form(pb)
        expect(pb.locator("article").filter(has_text="Synthetic advertiser A")).to_have_count(0)
        submit(pb, "Synthetic advertiser B", "national")
        expect(pb.locator("article").filter(has_text="Synthetic advertiser B")).to_contain_text("Nationwide")
        expect(pb.locator("article").filter(has_text="Synthetic advertiser A")).to_have_count(0)
        pa.reload()
        expect(row_a).to_contain_text("Received", timeout=30000)
        expect(pa.locator("article").filter(has_text="Synthetic advertiser B")).to_have_count(0)
        pa.goto(BASE+"/admin/advertising-inquiries")
        expect(pa.get_by_text("Access denied. Admin only.")).to_be_visible(timeout=30000)
        buyer, pc = login(browser, "buyer", "/pricing")
        pc.goto(BASE+"/pricing")
        expect(pc.get_by_role("heading", name="Advertise with Beezio")).to_be_visible(timeout=30000)
        expect(pc.get_by_role("heading", name="New advertising inquiry")).to_have_count(0)
        admin, pd = login(browser, "admin", "/admin/advertising-inquiries")
        expect(pd.get_by_role("heading", name="Advertising inquiry queue")).to_be_visible(timeout=60000)
        admin_a = pd.locator("article").filter(has_text="Synthetic advertiser A")
        admin_b = pd.locator("article").filter(has_text="Synthetic advertiser B")
        expect(admin_a).to_contain_text(fixtures["seller_a"]["email"], timeout=30000)
        expect(admin_b).to_contain_text(fixtures["seller_b"]["email"])
        admin_a.get_by_role("button", name="Mark under review").click()
        expect(pd.get_by_text("Inquiry status updated.", exact=False)).to_be_visible(timeout=30000)
        pd.get_by_label("Status").select_option("reviewing")
        expect(admin_a).to_contain_text("Under review", timeout=30000)
        pa.goto(BASE+"/business/promotions")
        expect(row_a).to_contain_text("Under review", timeout=30000)
        admin_a.get_by_role("button", name="Close inquiry (no ad)").click()
        expect(pd.get_by_text("Inquiry status updated.", exact=False)).to_be_visible(timeout=30000)
        pa.reload()
        expect(row_a).to_contain_text("Closed", timeout=30000)
        print("PASS: anonymous CTA, real login, both sellers' private rows, buyer and nonadmin denied, admin review and close reflected to seller.")
    finally:
        browser.close()
