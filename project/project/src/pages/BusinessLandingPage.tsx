import { useEffect } from 'react';
import landingPages from '../../shared/publicLandingPages.json';
import { Link } from "react-router-dom";
import { ArrowRight, Check, Palette } from "lucide-react";
import BusinessStartOptions from "../components/BusinessStartOptions";
import BusinessEarningsExample from "../components/BusinessEarningsExample";
import PublicLayout from "../components/layout/PublicLayout";
import {
  AudienceCards,
  pricingExplanation,
  WebsiteBenefits,
  WebsiteInvitation,
} from "../components/brand/BeezioBrand";

const content = {
  seller: {
    label: "For sellers",
    title: "Beezio. It’s your store.",
    description:
      "Bring your Main Street business online with a free storefront featuring your own brand and products. Set your prices, sell locally or ship nationwide, and optionally offer eligible products to affiliates. No monthly storefront or listing fees; standard checkout fees apply to sales.",
    features: [
      [
        "Design your own website",
        "Choose a template, add your branding, organize products, and create custom pages. Your hosted Beezio storefront is included.",
      ],
      [
        "Let others help you sell",
        "Make eligible products available to affiliates. They promote through their websites and tracked links, earning the commission shown for each sale.",
      ],
      [
        "Stay in control",
        "Set the amount you need to receive, manage product availability, and handle orders and fulfillment in your Business Center.",
      ],
    ],
  },
  affiliate: {
    label: "For affiliates",
    title: "Build a free affiliate storefront.",
    description:
      "Choose eligible Beezio products and earn commissions when your recommendations lead to qualifying sales. The seller fulfills the orders.",
    features: [
      [
        "Build a store people trust",
        "Create a free custom website with your branding and product collections. Give shoppers a reason to return with thoughtful picks and useful recommendations. No monthly or listing fees.",
      ],
      [
        "Turn recommendations into commissions",
        "Choose eligible marketplace products, review the commission offered, and add them to your store. Share tracked links with your audience and earn on qualifying sales attributed to you.",
      ],
      [
        "No inventory to fulfill",
        "Focus on connecting people with products. The seller or their supplier fulfills orders, while your Business Center keeps your promoted products, tracked sales, and payouts together. Your growth helps sellers grow, too.",
      ],
    ],
  },
  influencer: {
    label: "Beezio Referral Program",
    title: "Introduce shoppers, sellers, and affiliates. Earn on qualifying sales.",
    description:
      "An affiliate recommends products. A Beezio referral partner introduces shoppers, sellers, and affiliates. Share your referral link and earn when eligible people you referred participate in qualifying sales.",
    features: [
      [
        "Share one tracked referral link",
        "Invite product owners who may want to sell and people who may want to promote products as affiliates. When they join through your personal Beezio referral link, the platform can connect that seller or affiliate relationship to you.",
      ],
      [
        "Your earnings come from real product sales",
        "A signup by itself does not create a referral partner payment. When an eligible seller or affiliate you referred participates in a qualifying product sale, the applicable referral bonus can be recorded for you. There is no one-sale or two-sale cutoff simply because the referral has already produced a sale.",
      ],
      [
        "Help put more products in front of more people",
        "Sellers bring products. Affiliates help move those products. Referral partners help grow the network connecting them. There is no inventory to buy or orders to ship just to participate as a referral partner, and no specific level of earnings is promised.",
      ],
    ],
  },
  overview: {
    label: "How Beezio works",
    title: "A place to shop. A place to sell. A way to earn.",
    description:
      "Shoppers buy products. Sellers bring the products. Affiliates recommend them. Referral partners introduce businesses. Beezio brings the storefronts, checkout, and tracking together.",
    features: [
      [
        "Shop directly",
        "Explore the marketplace or visit a custom storefront. Choose your product, review shipping and the total, and check out on Beezio.",
      ],
      [
        "Build your free website",
        "Sellers and affiliates each get a custom website they design themselves. List your own products or curate eligible products from the marketplace.",
      ],
      [
        "Grow through recommendations",
        "Affiliates earn commissions by promoting products. Referral partners can earn on qualifying product sales involving eligible sellers and affiliates who joined through their referral link. Referral program compensation comes from qualifying sales, not from a signup by itself.",
      ],
    ],
  },
};

export default function BusinessLandingPage({
  audience,
}: {
  audience: keyof typeof content;
}) {
  const page = content[audience];
  useEffect(() => {
    const previousTitle = document.title;
    document.title = {
      seller: landingPages['/sellers'].title,
      affiliate: landingPages['/affiliates'].title,
      influencer: landingPages['/referrals'].title,
      overview: 'How Beezio Works | Beezio',
    }[audience];
    return () => { document.title = previousTitle; };
  }, [audience]);
  return (
    <PublicLayout>
      <section className="grid items-center gap-10 rounded-3xl bg-[#faf9f5] p-6 sm:p-10 lg:grid-cols-[1.35fr_1fr]">
        <div>
          <p className="bz-eyebrow">{page.label}</p>
          <h1 className="mt-4 text-3xl font-semibold leading-tight tracking-tight sm:text-5xl">
            {page.title}
          </h1>
          <p className="mt-5 leading-7 text-slate-600">{page.description}</p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link to={audience === "overview" ? "/signup" : `/signup?role=${audience}`} className="bz-button bz-button-gold">
              {{
                seller: "Start Your Free Store",
                affiliate: "Start your affiliate storefront",
                influencer: "Join free as a referral partner",
                overview: "Start your free website",
              }[audience]}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/marketplace" className="bz-button bz-button-outline">
              Shop the marketplace
            </Link>
            {audience === "affiliate" && (
              <a href="/pricing" className="bz-button bz-button-outline">Business pricing and optional promotions</a>
            )}
          </div>
        </div>
        <aside className="bz-panel p-7">
          <Palette className="h-7 w-7" aria-hidden="true" />
          <h2 className="mt-5 text-2xl font-semibold tracking-tight">
            Your website. Designed by you.
          </h2>
          <p className="mt-3 mb-6 text-sm leading-6 text-slate-600">
            For sellers with products and affiliates with great recommendations.
          </p>
          <WebsiteBenefits />
          <Link to="/faq/storefronts" className="bz-text-link mt-6">
            Website setup guide
            <ArrowRight className="h-4 w-4" />
          </Link>
        </aside>
      </section>
      {(audience === "seller" || audience === "overview") && <BusinessStartOptions />}
      {audience === "influencer" && (
        <section className="bz-panel mt-8 p-6 sm:p-8" aria-labelledby="influencer-example">
          <p className="bz-eyebrow">How referral earnings work</p>
          <h2 id="influencer-example" className="mt-3 text-2xl font-semibold">Refer once. Earn on ongoing qualifying sales.</h2>
          <p className="mt-4 leading-7 text-slate-600">
            Invite sellers and affiliates using your unique referral link. When they join through your link,
            you can keep earning from qualifying sales while their account and referral remain eligible.
          </p>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-5">
              <h3 className="font-semibold">Refer a shopper</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">Invite a new shopper using your Beezio referral link. You can earn on their qualifying purchases over time.</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-5">
              <h3 className="font-semibold">Refer a seller</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">When a seller you referred makes qualifying sales, you can earn referral rewards on those sales over time.</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-5">
              <h3 className="font-semibold">Refer an affiliate</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">When an affiliate you referred generates qualifying sales, you can continue earning referral rewards.</p>
            </div>
          </div>
          <p className="mt-4 text-sm leading-6 text-slate-600">Signups alone do not earn money. Earnings depend on eligible, attributed sales and remain subject to refunds and payout terms. Everyone receives the same program terms.</p>
          <Link to="/signup?role=influencer" className="bz-text-link mt-5">Join free and get your referral link <ArrowRight className="h-4 w-4" /></Link>
        </section>
      )}
      {(audience === "seller" || audience === "affiliate") && <BusinessEarningsExample />}
      <section className="grid gap-5 py-12 md:grid-cols-3">
        {page.features.map(([title, detail], index) => (
          <article key={title} className="bz-panel p-6">
            <p className="bz-eyebrow">0{index + 1}</p>
            <h2 className="mt-4 text-xl font-semibold">{title}</h2>
            <p className="mt-3 text-sm leading-7 text-slate-600">{detail}</p>
          </article>
        ))}
      </section>
      <section className="border-y border-slate-200 py-10">
        <h2 className="text-2xl font-semibold tracking-tight">
          Free to start. Transparent about how it works.
        </h2>
        <div className="mt-5 grid gap-6 lg:grid-cols-2">
          <div>
            <p className="text-sm leading-7 text-slate-600">
              {pricingExplanation}
            </p>
            <p className="mt-3 text-sm leading-7 text-slate-600">
              A shopper does not need an affiliate or business account to buy.
              Sellers, affiliates, and referral partners can get started free and
              manage their business from one account.
            </p>
          </div>
          <div>
            <p className="text-sm leading-7 text-slate-600">
              Affiliate and referral earnings depend on eligible, attributed
              sales. Income is not guaranteed. Returns, verification, and payout
              policies apply.
            </p>
            {audience === "influencer" && (
              <p className="mt-3 text-sm leading-7 text-slate-600">
                If you promote Beezio or a product and you may receive compensation,
                clearly disclose that financial relationship in the same post,
                video, message, or other promotion. Do not promise or imply that
                anyone is guaranteed to earn money by joining Beezio.
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-5">
              <Link to="/legal/payout-policy" className="bz-text-link">
                Payout policy
              </Link>
              <Link to="/legal/partner-terms" className="bz-text-link">
                Affiliate terms
              </Link>
              <Link to="/legal/influencer-terms" className="bz-text-link">
                Referral program terms
              </Link>
            </div>
          </div>
        </div>
      </section>
      <section className="py-12">
        <h2 className="mb-6 text-2xl font-semibold tracking-tight">
          Choose the account that fits what you do.
        </h2>
        <div className="mb-8 grid gap-4 sm:grid-cols-2">
          <div className="flex items-start gap-3 text-sm leading-6 text-slate-600">
            <Check className="mt-1 h-4 w-4 shrink-0" />
            <p>
              <strong className="font-semibold text-slate-900">
                Shopper Account:
              </strong>{" "}
              shop, track orders, view receipts, and get order support.
            </p>
          </div>
          <div className="flex items-start gap-3 text-sm leading-6 text-slate-600">
            <Check className="mt-1 h-4 w-4 shrink-0" />
            <p>
              <strong className="font-semibold text-slate-900">
                Business Account:
              </strong>{" "}
              one account lets you sell your own products, promote eligible products as an affiliate, and earn referral rewards as a Beezio referral partner. You can also shop with the same account.
            </p>
          </div>
        </div>
        <AudienceCards />
      </section>
      <WebsiteInvitation />
    </PublicLayout>
  );
}
