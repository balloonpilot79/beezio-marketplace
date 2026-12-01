import { Link } from "react-router-dom";
import { calculatePricing, TAX_RATE } from "../lib/pricing";
import { BUYER_REFERRER_REWARD_USD } from "../../shared/referralBonus";
import MarketplaceFeeRules from "./MarketplaceFeeRules";

const example = calculatePricing({ sellerDesiredAmount: 25, affiliateRate: 5, affiliateType: "flat_rate" });
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const amounts = [
  ["Seller payout", example.sellerAmount],
  ["Affiliate commission", example.affiliateAmount],
  ["Seller and affiliate referral allocation", example.referralAmount],
  ["Beezio platform fee", example.platformFee],
  ["Payment processing allowance", example.processingFee],
  ["Buyer price before shipping and tax", example.listingPrice],
] as const;

export default function BusinessEarningsExample() {
  return (
    <section className="bz-panel mt-8 p-6 sm:p-8" aria-labelledby="business-earnings-example">
      <h2 id="business-earnings-example" className="text-2xl font-semibold">
        Example sale with a {usd.format(example.sellerAmount)} seller payout
      </h2>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">
        In this example, a seller sets a {usd.format(example.affiliateAmount)} flat commission and an affiliate brings in a qualifying sale.
        The seller chooses the commission for each participating product.
      </p>
      <dl className="mt-4 max-w-2xl divide-y divide-slate-200">
        {amounts.map(([label, amount]) => (
          <div key={label} className="flex justify-between gap-4 py-2 text-sm">
            <dt>{label}</dt>
            <dd className="shrink-0 font-semibold tabular-nums">{usd.format(amount)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">The processing allowance uses the seller form’s {(TAX_RATE * 100).toLocaleString('en-US')}% estimated tax. The example total after estimated tax is {usd.format(example.estimatedCheckoutTotal)} before shipping.</p>
      <details className="mt-3 max-w-2xl space-y-2 text-sm text-slate-600">
        <summary className="cursor-pointer font-semibold">How Beezio calculates fees</summary>
        <MarketplaceFeeRules />
      </details>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">
        Eligibility and attribution determine who receives commissions and referral rewards.
        Beezio funds the {usd.format(BUYER_REFERRER_REWARD_USD)} per-item reward for an eligible shopper referrer from the platform fee.
        See the <Link className="underline" to="/legal/payout-policy">payout policy</Link> for timing and terms.
      </p>
    </section>
  );
}
