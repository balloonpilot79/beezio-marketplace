import { describe, expect, it } from 'vitest';
import { receiptFeeBreakdown, receiptMoney, renderReceiptHtml } from './receipt';

const order = {
  id: 'receipt-test',
  createdAt: '2026-11-17T16:00:00Z',
  status: 'paid',
  paymentProvider: 'PAYPAL',
  checkoutTest: true,
  totalAmount: 1,
  taxAmount: 0.07,
  items: [{ title: 'Checkout test', quantity: 1, price: 0.93, lineTotal: 0.93 }],
};

describe('downloadable receipts', () => {
  it('renders the same saved business breakdown as the order page', () => {
    const feeSummary = {
      seller_earnings: 0.20, affiliate_earnings: 0, influencer_earnings: 0,
      paypal_fee_estimate: 0.32, beezio_retained_total: 0.41, beezio_fee_gross: 0.05, tax_amount: 0.07,
    };
    const page = receiptFeeBreakdown(feeSummary);
    const html = renderReceiptHtml({ ...order, feeSummary });
    expect(html).toContain('Payment processor</strong> PayPal');
    expect(html).toContain('Sales tax $0.07');
    expect(html).toContain('Total Paid: $1.00');
    expect(html).toContain(page.platformFeeNote);
    for (const [label, amount] of page.rows) {
      expect(html).toContain(`<th scope="row">${label}</th><td style="text-align:right;">${receiptMoney(amount)}</td>`);
    }
  });

  it('shows saved buyer tax and line totals without business fields for a buyer-only receipt', () => {
    const html = renderReceiptHtml({ ...order, items: [
      { title: 'Discounted item', quantity: 2, price: 0.50, lineTotal: 0.93 },
    ] });
    expect(html).toContain('Sales tax $0.07');
    expect(html).toContain('text-align:right;">$0.93</td>');
    expect(html).not.toContain('Business payment breakdown');
    expect(html).not.toContain('Platform fee included');
  });
  it('shows a waived order fee and the actual amount paid', () => {
    const html = renderReceiptHtml({ ...order, totalAmount:22.92, platformOrderFee:0 });
    expect(html).toContain('Beezio order fee $0.00');
    expect(html).not.toContain('Beezio order fee $3.00');
    expect(html).toContain('Total Paid: $22.92');
  });

});
