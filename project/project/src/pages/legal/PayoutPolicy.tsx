import { MARKETPLACE_MINIMUM_PAYOUT_USD } from '../../../shared/marketplacePayoutPolicy';
import React from 'react';
import LegalPageLayout from './LegalPageLayout';

const PayoutPolicy: React.FC = () => (
  <LegalPageLayout title="Payout Policy" updated="December 3, 2026">
    <section>
      <p>
        Standard orders have a 14-day hold from completed payment. Booked services become eligible under a separate schedule after
        the provider submits completion photos and the customer confirms satisfaction.
      </p>
    </section>
    <section>
      <h2 className="text-xl font-semibold text-gray-900">Payout Schedule and Eligibility</h2>
      <ul className="list-disc list-inside space-y-2">
        <li>Eligible standard payouts and service affiliate payouts are processed on the 15th and the last calendar day of each month.</li>
        <li>Eligible service provider payouts are attempted automatically starting the next calendar day after confirmation, Central Time. Timing depends on PayPal accepting the payout.</li>
        <li>Beezio covers the PayPal payout transfer fee.</li>
        <li>Payouts are sent through PayPal only. A valid, confirmed PayPal payout email must be on file.</li>
        <li>The minimum payout is ${MARKETPLACE_MINIMUM_PAYOUT_USD.toFixed(2)} in eligible earnings per role. Smaller balances carry forward until the minimum is reached.</li>
        <li>Complete any required payout and tax information in your Business Center before funds can be released.</li>
        <li>Amounts and recipients are recorded in the order ledger at the time of sale.</li>
        <li>Payouts are not released during the standard hold.</li>
        <li>Orders that require shipping are not eligible for seller payout until valid tracking is on file.</li>
      </ul>
    </section>
    <section>
      <h2 className="text-xl font-semibold text-gray-900">Disputes and Payout Pauses</h2>
      <p>
        Disputes, chargebacks, suspected fraud, missing shipment tracking, or missing return-shipment evidence can
        pause only the affected order’s related funds until the issue is resolved. Other eligible earnings
        continue through the normal payout schedule; an issue with one order does not hold your entire balance.
      </p>
    </section>
  </LegalPageLayout>
);

export default PayoutPolicy;
