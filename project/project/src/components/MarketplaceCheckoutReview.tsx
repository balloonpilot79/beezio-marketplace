import React from 'react';
import type { CheckoutQuote } from '../utils/checkoutReview';
import { formatMoneyDisplay } from '../utils/moneyDisplay';

type Props = {
  fulfillment: 'shipping' | 'pickup' | 'service' | 'restaurant';
  estimate: { subtotal: number; shipping: number; tax: number; total: number; currency: string };
  quote: CheckoutQuote | null;
  accepted: boolean;
  onAccept: (checked: boolean) => void;
  paymentsReady: boolean;
};

export default function MarketplaceCheckoutReview({ fulfillment, estimate, quote, accepted, onAccept, paymentsReady }: Props) {
  const heading = React.useId();
  const totals = quote || estimate;
  const currency = totals.currency;
  const money = (value: number) => formatMoneyDisplay(value, currency);
  const amountRows: Array<[string, number]> = quote
    ? quote.subtotal !== undefined && quote.platformFee !== undefined && quote.processing !== undefined
      ? [['Merchandise', quote.subtotal], ['Beezio order fee', quote.platformFee], ['Payment processing allowance', quote.processing]]
      : [['Listed items (fees included in this amount)', Math.round((quote.total - quote.shipping - quote.tax) * 100) / 100]]
    : [['Listed item prices', estimate.subtotal]];
  amountRows.push([
    fulfillment === 'shipping' || totals.shipping > 0 ? (quote ? 'Shipping' : 'Estimated shipping') : 'Shipping (not required)',
    totals.shipping,
  ], [quote ? 'Tax' : 'Estimated tax', totals.tax]);
  return (
    <section aria-labelledby={heading} className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 sm:p-5">
      <h3 id={heading} className="text-lg font-semibold text-slate-900">2. Review your order</h3>
      <p className="mt-1 text-sm text-slate-700">
        {fulfillment === 'service' ? 'On-site service' : fulfillment === 'restaurant' ? 'Restaurant special' : fulfillment === 'pickup' ? 'Local pickup' : 'Ship to your address'}
        {' · '}{currency}
      </p>
      <p className="mt-2 text-sm text-slate-700">
        {quote ? 'Confirmed by Beezio’s checkout server. No payment has been submitted for this quote.'
          : 'This is an estimate, not a confirmed charge. Item prices may already include fees. The checkout server verifies the amount before PayPal approval.'}
      </p>
      <dl className="mt-4 space-y-2 text-sm text-slate-800">
        {amountRows.map(([name, amount]) => (
          <div key={name} className="flex items-start justify-between gap-4">
            <dt className="min-w-0">{name}</dt>
            <dd className="shrink-0 whitespace-nowrap font-medium tabular-nums">{money(amount)}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-4 border-t border-amber-200 pt-3 font-semibold text-slate-900">
          <dt>{quote ? 'Total to approve' : 'Estimated total'}</dt>
          <dd className="shrink-0 whitespace-nowrap text-xl tabular-nums">{money(totals.total)}</dd>
        </div>
      </dl>
      {!paymentsReady && <p role="status" className="mt-3 rounded-lg bg-white p-3 text-sm font-medium text-slate-800">Payments are not available right now. Nothing can be charged from this review.</p>}
      {quote && paymentsReady && (
        <label className="mt-4 flex min-h-11 items-start gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm font-semibold text-slate-900">
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={accepted} onChange={event => onAccept(event.target.checked)} />
          <span>I reviewed this total of {money(quote.total)}. I understand PayPal must still receive my payment approval.</span>
        </label>
      )}
    </section>
  );
}
