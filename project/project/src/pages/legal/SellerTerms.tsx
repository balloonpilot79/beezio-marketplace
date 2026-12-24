import { MARKETPLACE_ITEM_PRICING_COPY } from '../../../shared/marketplaceSaleV2';
import React from 'react';
import LegalPageLayout from './LegalPageLayout';

const SellerTerms: React.FC = () => (
  <LegalPageLayout title="Seller Terms" updated="July 13, 2026">
    <section>
      <h2 className="text-xl font-semibold text-gray-900">1. Seller Role</h2>
      <p>
        Sellers are independent merchants responsible for listing, pricing, fulfillment, and customer support.
        Beezio facilitates checkout and provides marketplace tools.
      </p>
    </section>
    <section>
      <h2 className="text-xl font-semibold text-gray-900">2. Merchant of Record</h2>
      <p>
        Sellers are the merchant of record for fulfillment and returns. Sellers must comply with applicable laws,
        payment rules, and product safety requirements.
      </p>
    </section>
    <section>
      <h2 className="text-xl font-semibold text-gray-900">3. Pricing and Commissions</h2>
      <ul className="list-disc list-inside space-y-2">
        <li>Sellers enter an item price, any optional affiliate commission, and shipping where applicable. Review the pricing terms shown for the listing and the order’s payout details.</li>
        <li>Beezio calculates the displayed buyer price. Orders already placed use the pricing terms saved for that order.</li>
        {import.meta.env.VITE_MARKETPLACE_ITEM_PRICING_V2 === 'true' && <>
          <li>For listings using earlier item-priced marketplace terms: {MARKETPLACE_ITEM_PRICING_COPY.fee} {MARKETPLACE_ITEM_PRICING_COPY.buyer}</li>
          <li>{MARKETPLACE_ITEM_PRICING_COPY.affiliate}</li>
          <li>{MARKETPLACE_ITEM_PRICING_COPY.referral}</li>
        </>}
        {import.meta.env.VITE_MARKETPLACE_ORDER_PRICING_V4 === 'true' && <>
          <li>Opted-in checkout-priced listings use one Beezio fee per seller checkout on its merchandise subtotal: none up to $5, $2.25 up to $15, $2.50 up to $25, $3 up to $50, $4 up to $100, and 4% above $100.</li>
          <li>The displayed buyer price includes an allowance for payment processing. Seller-set shipping and applicable taxes are reviewed before payment. Seller ask is preserved on direct sales.</li>
          <li>Eligible positive-fee purchases may earn the existing $1 buyer-referrer and 50¢ seller-referrer rewards, funded by Beezio. Zero-fee checkout-priced purchases do not earn platform-funded rewards. Prior order terms are unchanged.</li>
        </>}
      </ul>
    </section>
    <section>
      <h2 className="text-xl font-semibold text-gray-900">4. Payout Schedule</h2>
      <ul className="list-disc list-inside space-y-2">
        <li>Standard earnings have a 14-day hold and are then eligible for the next payday on the 15th or last calendar day of the month.</li>
        <li>Payouts require a valid PayPal email and completion of required verification.</li>
        <li>Orders that require shipping are not eligible for seller payout until a valid tracking number is entered.</li>
        <li>Disputes, chargebacks, suspected fraud, or missing shipment evidence may delay payouts.</li>
      </ul>
    </section>
    <section>
      <h2 className="text-xl font-semibold text-gray-900">5. Returns and Disputes</h2>
      <ul className="list-disc list-inside space-y-2">
        <li>Sellers define return windows and policies consistent with Beezio minimum requirements.</li>
        <li>Sellers must respond to disputes and provide evidence such as tracking, delivery confirmation, or carrier records.</li>
        <li>If a seller authorizes a return, the buyer must provide return shipment tracking before the return or refund is finalized unless Beezio states otherwise.</li>
      </ul>
    </section>
  </LegalPageLayout>
);

export default SellerTerms;
