export const TEST_ITEM_TITLE = 'test item';
export const TEST_ITEM_PRICE = 0.99;
export const TEST_ITEM_SELLER_AMOUNT = 0.76;
export const TEST_ITEM_AFFILIATE_AMOUNT = 0.02;
export const TEST_ITEM_BEEZIO_FEE = 0.05;
export const TEST_ITEM_INFLUENCER_FEE = 0.01;
export const TEST_ITEM_PLATFORM_GROSS = TEST_ITEM_BEEZIO_FEE + (TEST_ITEM_INFLUENCER_FEE * 2);
export const TEST_ITEM_PROCESSING_FEE = Math.round((TEST_ITEM_PRICE - TEST_ITEM_SELLER_AMOUNT - TEST_ITEM_AFFILIATE_AMOUNT - TEST_ITEM_PLATFORM_GROSS) * 100) / 100;

export const isTestItemTitle = (value: unknown): boolean =>
  String(value || '').trim().toLowerCase().startsWith(TEST_ITEM_TITLE);

export const buildTestProductPayload = (sellerProfileId: string) => ({
  title: `${TEST_ITEM_TITLE} - paypal live split check`,
  description: 'Admin-only PayPal live card-processing test product for validating BeeZio payouts and split tracking.',
  price: TEST_ITEM_PRICE,
  calculated_customer_price: TEST_ITEM_PRICE,
  seller_amount: TEST_ITEM_SELLER_AMOUNT,
  seller_ask: TEST_ITEM_SELLER_AMOUNT,
  seller_ask_price: TEST_ITEM_SELLER_AMOUNT,
  commission_rate: 0,
  commission_type: 'flat_rate',
  flat_commission_amount: TEST_ITEM_AFFILIATE_AMOUNT,
  affiliate_commission_type: 'flat',
  affiliate_commission_value: TEST_ITEM_AFFILIATE_AMOUNT,
  affiliate_payout_amount: TEST_ITEM_AFFILIATE_AMOUNT,
  influencer_allocation_amount: TEST_ITEM_INFLUENCER_FEE * 2,
  platform_fee: TEST_ITEM_BEEZIO_FEE,
  paypal_processing_allowance: TEST_ITEM_PROCESSING_FEE,
  affiliate_enabled: true,
  category: 'Admin Test',
  stock_quantity: 999,
  images: [],
  tags: [
    'Beezio Admin Test',
    'PayPal Live Test',
    `Seller ${TEST_ITEM_SELLER_AMOUNT.toFixed(2)}`,
    `Affiliate ${TEST_ITEM_AFFILIATE_AMOUNT.toFixed(2)}`,
    `Influencers ${(TEST_ITEM_INFLUENCER_FEE * 2).toFixed(2)}`,
    `Beezio ${TEST_ITEM_BEEZIO_FEE.toFixed(2)}`,
  ],
  shipping_options: [],
  shipping_price: 0,
  shipping_cost: 0,
  requires_shipping: false,
  is_digital: false,
  is_subscription: false,
  status: 'active',
  is_promotable: true,
  is_active: true,
  seller_id: sellerProfileId,
});
