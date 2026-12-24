import PoweredByBeezioBadge from '../PoweredByBeezioBadge';
import { poweredByBeezioUrl } from '../../utils/shareAndEarnLinks';
import {
  ArrowRight,
  Check,
  Globe,
  Palette,
  ShoppingBag,
  Store,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";

export const websiteBenefits = [
  "Free basic websites for local businesses and sellers",
  "Your design, your branding, your product collection",
  "Free to open a basic store. No monthly or listing fee for the basic store.",
];

export const pricingExplanation =
  "Basic directory profiles and storefronts are free. Optional paid advertising is separate. Shoppers see product price, shipping and applicable tax before payment.";

export const audiences = [
  {
    id: "seller",
    icon: Store,
    label: "For sellers",
    title: "Your products. More reach.",
    description:
      "Create your free website, list your products, and reach local and nationwide shoppers.",
    action: "Explore selling",
    href: "/sellers",
  },
  {
    id: "affiliate",
    icon: Globe,
    label: "For local businesses",
    title: "Get discovered in your town.",
    description:
      "Claim a free business page, share local specials and explore optional advertising.",
    action: "Explore local advertising",
    href: "/pricing",
  },
  {
    id: "influencer",
    icon: Users,
    label: "For community partners",
    title: "Bring your Main Street online.",
    description:
      "Chambers of Commerce and merchant networks can contact Beezio about local partnerships and free launch promotion.",
    action: "Explore Chamber partnerships",
    href: "/about#chambers",
  },
  {
    id: "shopper",
    icon: ShoppingBag,
    label: "For shoppers",
    title: "Find your next favorite.",
    description:
      "Browse the marketplace, explore independent stores, and buy directly on Beezio. No selling or promoting required.",
    action: "Shop the marketplace",
    href: "/marketplace",
  },
] as const;

export function BeezioMark({
  subtitle = "Shop Local. Sell Everywhere.",
  inverse = false,
}: {
  subtitle?: string;
  inverse?: boolean;
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2.5">
      <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#ffd02c] text-2xl font-black leading-none text-[#102c48]">⬡</span>
      <span className="leading-tight">
        <span className={`block text-lg font-bold tracking-tight ${inverse ? 'text-white' : 'text-[#102c48]'}`}>
          beezio<span className="text-[#ffd02c]">.</span>
        </span>
        <span className={`bz-mark-subtitle block text-[10px] font-medium tracking-wide ${inverse ? 'text-slate-300' : 'text-slate-600'}`}>
          {subtitle}
        </span>
      </span>
    </span>
  );
}

export function AudienceCards() {
  return (
    <div>
      <div className="grid gap-4 md:grid-cols-3">
        {audiences
          .filter((audience) => audience.id !== "shopper")
          .map(
            ({ id, icon: Icon, label, title, description, action, href }) => (
              <article key={id} className="bz-panel flex flex-col p-6">
                <Icon
                  aria-hidden="true"
                  className="mb-6 h-6 w-6 text-[#101820]"
                />
                <p className="bz-eyebrow">{label}</p>
                <h3 className="mt-3 text-xl font-semibold tracking-tight">
                  {title}
                </h3>
                <p className="mt-3 flex-1 text-sm leading-6 text-slate-600">
                  {description}
                </p>
                <Link to={href} className="bz-text-link mt-6">
                  {action}
                  <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
                </Link>
              </article>
            ),
          )}
      </div>
      <aside className="mt-5 flex flex-col justify-between gap-4 rounded-xl bg-[#faf9f5] p-6 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <ShoppingBag className="mt-1 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="text-base font-semibold">
              Just here to shop? You’re welcome, too.
            </h3>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              Discover products and buy directly. No selling or promoting
              required.
            </p>
          </div>
        </div>
        <Link to="/marketplace" className="bz-text-link shrink-0">
          Shop the marketplace
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </aside>
    </div>
  );
}

export function WebsiteBenefits() {
  return (
    <ul className="space-y-3 text-sm text-slate-700">
      {websiteBenefits.map((benefit) => (
        <li key={benefit} className="flex items-start gap-3">
          <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{benefit}</span>
        </li>
      ))}
    </ul>
  );
}

export function WebsiteInvitation() {
  return (
    <section className="bz-panel grid gap-7 bg-[#faf9f5] p-6 sm:p-10 lg:grid-cols-[1fr_auto] lg:items-center">
      <div>
        <p className="bz-eyebrow">Made for Main Street businesses</p>
        <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
          Your website. Your way. Free.
        </h2>
        <p className="mt-3 max-w-2xl text-slate-600">
          Choose a template, make it your own, and build a store around your
          products and your business.
        </p>
      </div>
      <Link to="/signup" className="bz-button bz-button-gold">
        <Palette className="h-4 w-4" aria-hidden="true" />
        Start your free website
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </section>
  );
}

/** A quiet platform signature; never replaces a store owner's branding. */
export function StorefrontSignature({ ownerId }: { ownerId?: string } = {}) {
  return (
    <div className="border-t border-slate-200 bg-[#faf9f5] px-4 py-5 text-[#101820]">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 text-xs sm:flex-row">
        <PoweredByBeezioBadge ownerId={ownerId} />
        <div className="flex flex-wrap justify-center gap-x-5 gap-y-2">
          <Link to="/account" className="text-slate-600 hover:text-slate-900">
            Your orders & support
          </Link>
          <a
            href={poweredByBeezioUrl(ownerId)}
            className="font-semibold text-slate-700 hover:text-slate-900"
          >
            Create your free website <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>
    </div>
  );
}
