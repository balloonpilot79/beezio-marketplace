import React from 'react';

const PayoutTimingNotice: React.FC = () => (
  <div className="border border-amber-200 bg-amber-50 rounded-lg p-4 text-sm text-amber-900">
    <div className="font-semibold mb-1">Payout Timing Notice</div>
    <div>
      Standard orders have a 14-day hold after payment. Eligible standard payouts run on the 15th and the last day of each month.
      For booked services, the provider submits completion photos and the customer confirms satisfaction. Eligible provider payouts are attempted automatically
      starting the next day, subject to PayPal availability. Service affiliate earnings are paid on the regular schedule. Disputes can pause the affected order’s funds.
    </div>
  </div>
);

export default PayoutTimingNotice;
