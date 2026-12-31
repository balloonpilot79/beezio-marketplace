import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import HomePageBZO from "../../pages/HomePageBZO";
import JoinPage from "../../pages/JoinPage";
import BusinessLandingPage from "../../pages/BusinessLandingPage";
import GlobalHeaderBar from "../GlobalHeaderBar";
import StorefrontShoppingLinks from "../storefront/StorefrontShoppingLinks";
import StorefrontBuyerShell from "../storefront/StorefrontBuyerShell";
import DashboardRoleSelector from "../../pages/DashboardRoleSelector";
import { audiences, websiteBenefits } from "./BeezioBrand";

const state = vi.hoisted(() => ({
  user: null as any,
  profile: null as any,
  userRoles: [] as string[],
  loading: false,
}));
vi.mock("../../contexts/AuthContextMultiRole", () => ({
  useAuth: () => ({ ...state, hasRole: (role: string) => state.userRoles.includes(role), signOut: vi.fn() }),
}));
vi.mock("../../contexts/CartContext", () => ({
  useCart: () => ({ getTotalItems: () => 2 }),
}));
vi.mock("../../utils/cjImportAccess", () => ({
  canAccessCJImport: () => false,
}));

const render = (element: React.ReactElement, location = "/") =>
  renderToStaticMarkup(
    <StaticRouter location={location}>{element}</StaticRouter>,
  );

beforeEach(() => {
  state.user = null;
  state.profile = null;
  state.userRoles = [];
  state.loading = false;
});

describe("Beezio public message and account boundaries", () => {
  it("leads with shopping and keeps seller signup available", () => {
    expect(audiences.map((item) => item.id)).toEqual([
      "seller",
      "affiliate",
      "influencer",
      "shopper",
    ]);
    const html = render(<HomePageBZO />);
    expect(html).toContain("Explore your town");
    expect(html.match(/role="search"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Search Beezio products"');
    expect(html).toContain("Business directory");
    expect(html).toContain("Daily Deals");
    expect(html).toContain('href="/signup?intent=community"');
    expect(html).toContain('href="/signup?intent=sell"');
    expect(html).toContain('href="/marketplace?area=nationwide"');
    expect(html).not.toContain('aria-label="Filter homepage products by category"');
    expect(html).not.toContain("fixed inset-x");
  });
  it("carries a chosen area into local and statewide shopping links", () => {
    const html = render(<HomePageBZO />, "/?city=Ottumwa&state=IA&zip=52501#site-index");
    expect(html).toContain("Ottumwa, IA");
    expect(html).toContain('/marketplace?area=local&amp;town_shop=1&amp;city=Ottumwa&amp;state=IA&amp;zip=52501');
    expect(html).toContain('/marketplace?area=state&amp;city=Ottumwa&amp;state=IA&amp;zip=52501');
  });
  it("keeps a referral code when the homepage opens seller signup directly", () => {
    const html = render(<HomePageBZO />, "/?recruit=example");
    expect(html).toContain('href="/signup?intent=sell&amp;recruit=example"');
  });
  it.each(["seller", "affiliate", "influencer", "overview"] as const)(
    "keeps %s messaging consistent",
    (audience) => {
      const html = render(<BusinessLandingPage audience={audience} />);
      expect(html).toContain("Shop Local. Sell Everywhere.");
      if (audience === "affiliate" || audience === "influencer") {
        expect(html).toContain(audience === "influencer" ? "One free account. One personal referral link." : "Existing account and program information");
        expect(html).toContain("Sign in");
        expect(html).toContain("/legal/influencer-terms");
        expect(html).not.toContain("Start your affiliate storefront");
      } else {
        expect(html).toContain("Shop the marketplace");
        expect(html).toContain("support@beezio.co");
        expect(html).toContain("Advertise locally");
      }
    },
  );
  it("opens the same referral account for logged-in people and new shoppers", () => {
    const anonymous = render(<BusinessLandingPage audience="influencer" />, "/referrals");
    expect(anonymous).toContain('href="/account/signup?next=%2Faccount%3Ftab%3Dambassador"');
    expect(anonymous).toContain('href="/account/login?next=%2Faccount%3Ftab%3Dambassador"');
    expect(anonymous).toContain("No earnings are guaranteed");
    state.user = { id: "owner" };
    const signedIn = render(<BusinessLandingPage audience="influencer" />, "/referrals");
    expect(signedIn).toContain('href="/account?tab=ambassador"');
    expect(signedIn).not.toContain('href="/account/signup?next=%2Faccount%3Ftab%3Dambassador"');
  });
  it("explains directory and store signup and preserves referral credit for shoppers too", () => {
    const html = render(<JoinPage />, "/join?recruit=example");
    expect(html).toContain("List my business locally");
    expect(html).toContain(">Business Owner</h2>");
    expect(html).toContain(">Shopper</h2>");
    expect(html).toContain('href="/signup?intent=community&amp;recruit=example"');
    expect(html).toContain(">Affiliate</h2>");
    expect(html).toContain('href="/signup?intent=sell&amp;recruit=example"');
    expect(html).toContain('href="/signup?intent=earn&amp;recruit=example"');
    expect(html).toContain('href="/account/signup?recruit=example"');
  });
  it("carries the official invite’s separate signed-capture marker into all account choices", () => {
    const html = render(<JoinPage />, "/join?city=Ottumwa&state=IA&recruit=BZO123456&ambassador=BZO123456");
    for (const intent of ["community", "sell", "earn"]) {
      expect(html).toContain(`/signup?intent=${intent}&amp;recruit=BZO123456&amp;city=Ottumwa&amp;state=IA&amp;ambassador=BZO123456`);
    }
    expect(html).toContain('/account/signup?recruit=BZO123456&amp;ambassador=BZO123456');
  });
  it("keeps a town and referral in both business onboarding paths", () => {
    const query = "?city=Ottumwa&state=IA&zip=52501&recruit=example";
    for (const [page, path] of [[<HomePageBZO />, "/"], [<JoinPage />, "/join"]] as const) {
      const html = render(page, path + query + (path === "/" ? "#site-index" : ""));
      for (const intent of ["community", "sell"]) {
        expect(html).toContain(`/signup?intent=${intent}&amp;recruit=example&amp;city=Ottumwa&amp;state=IA&amp;zip=52501`);
      }
    }
  });
  it("shows the town seller invitation in the fallback without a private affiliate link", () => {
    const html = render(<HomePageBZO />, "/?city=Daytona%20Beach&state=FL#site-index");
    expect(html).toContain("Got something to sell in Daytona Beach?");
    expect(html).toContain("Sell Here");
    expect(html).toContain('href="/seller/signup?city=Daytona+Beach&amp;state=FL"');
    expect(html.indexOf("Got something to sell")).toBeLessThan(html.indexOf("Shop local</a>"));
    expect(html).not.toContain('href="/affiliate/dashboard"');
  });
  it("sends signed-in sellers to their directory and store tools", () => {
    state.user = { id: "seller", email: "seller@example.invalid" };
    state.userRoles = ["seller"];
    const html = render(<BusinessLandingPage audience="seller" />, "/sellers");
    expect(html).toContain('href="/business/community"');
    expect(html).toContain('href="/store-builder"');
  });
  it("leaves the homepage search to the local shopping header", () => {
    expect(render(<GlobalHeaderBar />)).not.toContain('aria-label="Search Beezio products"');
    expect(render(<GlobalHeaderBar />, "/marketplace")).toContain('aria-label="Search Beezio products"');
  });
  it("keeps cart and sign-in visible to guests", () => {
    const html = render(<GlobalHeaderBar />);
    expect(html).toContain('aria-label="Cart, 2 items"');
    expect(html).toContain('aria-label="Earn on Beezio"');
    expect(html).toContain('href="/auth/login"');
    expect(html).toContain('href="/join"');
    expect(html).not.toContain('href="/business"');
    expect(html).not.toContain('href="/business/products/add"');
  });
  it("keeps business shortcuts out of buyer-only navigation", () => {
    state.user = { id: "buyer", email: "test@example.invalid" };
    state.userRoles = ["buyer"];
    const html = render(<GlobalHeaderBar />);
    expect(html).toContain('href="/account"');
    expect(html).not.toContain('href="/business"');
    expect(html).not.toContain('href="/business/products/add"');
  });
  it.each(["seller", "affiliate", "influencer"])(
    "gives %s access to both account spaces",
    (role) => {
      state.user = { id: role };
      state.userRoles = [role];
      const html = render(<GlobalHeaderBar />);
      expect(html).toContain('href="/business"');
      expect(html).toContain('href="/account"');
      expect(html).toContain('href="/business/products/add"');
      expect(html).toContain('grid-cols-6');
    },
  );
  it("gives business users a dashboard route from the shopper account shell", () => {
    state.user = { id: "seller", email: "seller@example.invalid" };
    state.profile = { role: "seller" };
    state.userRoles = ["seller"];
    const html = render(
      <StorefrontBuyerShell
        branding={{
          kind: "generic",
          name: "Your Account",
          tagline: "Orders and receipts.",
          logoUrl: null,
          backgroundImageUrl: null,
          homePath: "/",
        }}
      >
        <div>Account content</div>
      </StorefrontBuyerShell>,
      "/account",
    );
    expect(html).toContain('href="/business"');
    expect(html).toContain("Business Center");
  });
  it("uses shopper-only links on custom pages and preserves the return path", () => {
    const html = render(<StorefrontShoppingLinks />, "/store/marebelle/about");
    expect(html).toContain("/account/login?next=%2Fstore%2Fmarebelle%2Fabout");
    expect(html).toContain("/account/signup?next=%2Fstore%2Fmarebelle%2Fabout");
    expect(html).toContain('href="/cart"');
    expect(html).not.toContain("/business");
  });
  it("does not crash the role selector while auth is loading", () => {
    state.loading = true;
    expect(render(<DashboardRoleSelector />)).toContain("Loading your account");
  });
});
