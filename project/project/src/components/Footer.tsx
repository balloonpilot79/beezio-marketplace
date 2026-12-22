import { NATIONAL_GIVEAWAY_PUBLIC_ACTIVE } from '../../shared/nationalGiveaway';
import React from "react";
import { Link, useLocation } from "react-router-dom";
import SiteIndex from "./SiteIndex";
import { BeezioMark } from "./brand/BeezioBrand";
import {giveawayLink} from "./TownGiveawayBanner";
import {townDirectoryIdentity} from "../utils/townPowerhouseSpotlight";

const groups = [
  {
    title: "Shop",
    links: [
      ["Marketplace", "/marketplace"],
      ["Business directory", "/stores"],
      ["Shopper account", "/account"],
      ["Orders & support", "/account?tab=orders"],
      ["Shipping", "/shipping"],
      ["Returns & refunds", "/returns"],
    ],
  },
  {
    title: "Build & earn",
    links: [
      ["Earn on Beezio", "/earn"],
      ["Free seller pages", "/sellers"],
      ["Affiliate storefronts", "/affiliates"],
      ["Referral program", "/referrals"],
      ["How it works", "/how-it-works"],
      ["Business Center", "/business"],
      ...(import.meta.env.VITE_BEEZIO_CHAMBER_PARTNERSHIPS === "true" ? [["Chamber partnerships", "/chamber-partnerships"]] : []),
    ],
  },
  {
    title: "Help & company",
    links: [
      ["Help center", "/help-center"],
      ["FAQ", "/faq"],
      ["Contact us", "/contact"],
      ["About Beezio", "/about"],
    ],
  },
];
const terms = [
  ["Terms", "/legal/terms"],
  ["Privacy", "/legal/privacy"],
  ["Seller terms", "/legal/seller-terms"],
  ["Affiliate terms", "/legal/partner-terms"],
  ["Referral program terms", "/legal/influencer-terms"],
  ["Payout policy", "/legal/payout-policy"],
  ["Refund policy", "/legal/refund-policy"],
  ["Dispute policy", "/legal/dispute-policy"],
];

const Footer: React.FC<{ resolveHref?: (path: string) => string; compact?: boolean }> = ({ resolveHref = path => path, compact = false }) => {
  const { hash, pathname, search } = useLocation();
  const townMatch=pathname.match(/^\/directory\/([a-z]{2})\/([^/]+)/i);
  const town=townMatch?townDirectoryIdentity(townMatch[1],townMatch[2]):undefined;
  const entryUrl=giveawayLink(town?{city:town.city,state:town.state,zip:""}:undefined,search,true);
  const giveawayFooter=<div id="giveaway-free-entry-footer" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 my-2 text-sm text-slate-900">
    <strong>Beezio giveaway</strong><p className="mt-1">No purchase or sharing required. Free entry and official rules:</p>
    <Link className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2" to={resolveHref(entryUrl)}>Terms and Conditions</Link>
  </div>;
  const siteIndexOpen = hash === "#site-index" && pathname !== "/site-index";
  if (compact) return <footer className="border-t border-amber-200 bg-white text-slate-600">
    <div className="mx-auto max-w-7xl px-4 py-3 text-xs sm:px-6">
      {NATIONAL_GIVEAWAY_PUBLIC_ACTIVE&&giveawayFooter}
      <nav aria-label="Footer links" className="flex flex-wrap items-center gap-x-4">
        <Link className="py-3 font-semibold text-slate-900" to={resolveHref('/')}>Beezio</Link>
        <Link className="py-3" to={resolveHref('/earn')}>Earn on Beezio</Link>
        <Link className="py-3" to={resolveHref('/help-center')}>Help</Link>
        <Link className="py-3" to={resolveHref('/legal/terms')}>Terms</Link>
        <Link className="py-3" to={resolveHref('/legal/privacy')}>Privacy</Link>
        <Link id={siteIndexOpen ? "site-index" : undefined} className="py-3" to={resolveHref("/site-index")}>Site Index</Link>
      </nav>
      <details>
        <summary className="cursor-pointer py-2">More site links</summary>
        <div className="flex flex-wrap gap-x-4 gap-y-2 pb-2">
          {[...groups.flatMap(group => group.links), ...terms.slice(2)].filter(([, href]) => href !== '/earn').map(([label, href]) =>
            <Link key={href} className="py-2" to={resolveHref(href)}>{label}</Link>)}
        </div>
      </details>
      {siteIndexOpen && <SiteIndex open resolveHref={resolveHref} />}
    </div>
  </footer>;
  return (
  <footer className="border-t-4 border-amber-300 bg-white pb-20 text-slate-600 xl:pb-0">
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.35fr_1fr_1fr_1fr]">
        <div>
          <Link to={resolveHref("/")} aria-label="Beezio home">
            <BeezioMark />
          </Link>
          <p className="mt-5 max-w-xs text-sm leading-6">
            Shop products and discover independent businesses on Beezio Marketplace and Directory.
          </p>
          <a
            href="mailto:support@beezio.co"
            className="mt-4 inline-flex text-xs text-amber-800 hover:text-slate-950"
          >
            support@beezio.co
          </a>
        </div>
        {groups.map((group) => (
          <nav key={group.title} aria-label={group.title}>
            <h2 className="text-sm font-semibold text-slate-900">
              {group.title}
            </h2>
            <ul className="mt-4 space-y-3 text-xs">
              {group.links.map(([label, href]) => (
                <li key={href}>
                  <Link
                    to={resolveHref(href)}
                    className="text-slate-600 hover:text-amber-800"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      {NATIONAL_GIVEAWAY_PUBLIC_ACTIVE&&giveawayFooter}
      <div className="mt-10 flex flex-col justify-between gap-4 border-t border-slate-200 pt-6 text-[11px] lg:flex-row">
        <p>© {new Date().getFullYear()} Beezio. All rights reserved.</p>
        <nav aria-label="Footer links" className="flex flex-wrap gap-x-4 gap-y-3">
          <Link id={siteIndexOpen ? "site-index" : undefined} to={resolveHref("/site-index")}
            className="scroll-mt-36 rounded text-slate-600 hover:text-amber-800 focus-visible:outline-2 focus-visible:outline-amber-600">
            Site Index
          </Link>
          {terms.map(([label, href]) => (
            <Link
              key={href}
              to={resolveHref(href)}
              className="text-slate-600 hover:text-amber-800"
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
      {siteIndexOpen && <SiteIndex open resolveHref={resolveHref} />}
    </div>
  </footer>
  );
};

export default Footer;
