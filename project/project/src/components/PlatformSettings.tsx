import { useState } from 'react';
import { Link } from 'react-router-dom';
import { calculatePricing, TAX_RATE } from '../lib/pricing';
import { formatCurrency } from '../utils/pricing';
import { MARKETPLACE_MINIMUM_PAYOUT_USD, MARKETPLACE_PAYOUT_HOLD_DAYS } from '../../shared/marketplacePayoutPolicy';
import MarketplaceFeeRules, { MarketplaceReferralRules } from './MarketplaceFeeRules';

const section = 'space-y-3 rounded-xl border bg-white p-5';

export default function PlatformSettings() {
  const [ask, setAsk] = useState('25');
  const [commission, setCommission] = useState('5');
  const quote = Number(ask) > 0 ? calculatePricing({
    sellerDesiredAmount: Number(ask), affiliateRate: Number(commission), affiliateType: 'flat_rate',
  }) : null;

  return <main className="mx-auto max-w-4xl space-y-5 px-4 py-8">
    <h1 className="text-2xl font-bold">Marketplace fee settings</h1>
    <section className={section}>
      <h2 className="text-lg font-semibold">Current checkout rules</h2>
      <MarketplaceFeeRules />
      <MarketplaceReferralRules />
    </section>
    <section className={section}>
      <h2 className="text-lg font-semibold">Fee calculator</h2>
      <p>Uses the seller form’s {(TAX_RATE * 100).toLocaleString('en-US')}% estimated tax and no shipping.</p>
      <div className="flex flex-wrap gap-4">
        <label className="grid gap-1">Seller ask in dollars
          <input className="rounded border px-3 py-2" type="number" min="0" step="0.01" value={ask} onChange={event => setAsk(event.target.value)} />
        </label>
        <label className="grid gap-1">Flat affiliate commission in dollars
          <input className="rounded border px-3 py-2" type="number" min="0" step="0.01" value={commission} onChange={event => setCommission(event.target.value)} />
        </label>
      </div>
      {quote && <dl className="max-w-xl divide-y">
        {([
          ['Seller payout', quote.sellerAmount], ['Affiliate commission', quote.affiliateAmount],
          ['Seller and affiliate referral allocation', quote.referralAmount], ['Beezio platform fee', quote.platformFee],
          ['Payment processing allowance', quote.processingFee], ['Buyer price before tax and shipping', quote.listingPrice],
          ['Estimated sales tax', quote.taxAmount], ['Estimated checkout total', quote.estimatedCheckoutTotal],
        ] as const).map(([label, amount]) => <div key={label} className="flex justify-between gap-3 py-2">
          <dt>{label}</dt><dd className="font-semibold tabular-nums">{formatCurrency(amount)}</dd>
        </div>)}
      </dl>}
    </section>
    <section className={section}>
      <h2 className="text-lg font-semibold">Payouts and advertising</h2>
      <p>{formatCurrency(MARKETPLACE_MINIMUM_PAYOUT_USD)} eligible minimum per role. Earnings have a {MARKETPLACE_PAYOUT_HOLD_DAYS}-day hold. PayPal paydays are the 15th and last day of each month. Beezio covers the payout transfer fee.</p>
      {import.meta.env.VITE_ADVERTISING_INQUIRIES_ENABLED === 'true' && <p><Link className="underline" to="/admin/advertising-inquiries">Advertising inquiries</Link> · Review private requests without activating ads or billing.</p>}
      <p><Link className="underline" to="/admin/payouts">Payout queue</Link> · <Link className="underline" to="/admin/promotions">Daily deal and featured placement rates</Link> · <Link className="underline" to="/admin/business-launch#premium-proposal">Premium proposal</Link></p>
    </section>
  </main>;
}
