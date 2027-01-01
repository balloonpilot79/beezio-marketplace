import { computeFixedTierPricing } from '../../../shared/customerPrice';
import { describe, expect, it } from 'vitest';
import { finalizePayPalOrderPayment } from './paypal-order-finalization';
import { mirrorOrderToLegacyFinance } from './legacy-finance-mirror';

class MockQuery {
  private filters: Record<string, unknown> = {};
  private lteFilters: Record<string, unknown> = {};
  private inFilters: Record<string, unknown[]> = {};
  private pendingInsert: any[] | null = null;
  private pendingUpdate: Record<string, any> | null = null;
  constructor(private table: string, private store: Record<string, any[]>) {}
  select() { return this; }
  eq(column: string, value: unknown) { this.filters[column] = value; return this; }
  in(column: string, values: unknown[]) { this.inFilters[column] = values; return this; }
  lte(column: string, value: unknown) { this.lteFilters[column] = value; return this; }
  limit() { return this; }
  order() { return this; }
  insert(payload: any) {
    const rows = Array.isArray(payload) ? payload : [payload];
    this.pendingInsert = rows.map((row, index) => ({
      id: row?.id || `${this.table}-${(this.store[this.table] || []).length + index + 1}`,
      ...row,
    }));
    this.store[this.table] = [...(this.store[this.table] || []), ...this.pendingInsert];
    return this;
  }
  upsert(payload: any, options?: { onConflict?: string }) {
    const rows = Array.isArray(payload) ? payload : [payload];
    const conflictKeys = String(options?.onConflict || '').split(',').map((key) => key.trim()).filter(Boolean);
    const affected: any[] = [];
    for (const row of rows) {
      const existing = conflictKeys.length
        ? (this.store[this.table] || []).find((candidate) =>
            conflictKeys.every((key) => String(candidate?.[key] ?? '') === String(row?.[key] ?? ''))
          )
        : null;
      if (existing) {
        Object.assign(existing, row);
        affected.push(existing);
      } else {
        const inserted = {
          id: row?.id || `${this.table}-${(this.store[this.table] || []).length + 1}`,
          ...row,
        };
        this.store[this.table] = [...(this.store[this.table] || []), inserted];
        affected.push(inserted);
      }
    }
    this.pendingInsert = affected;
    return this;
  }
  update(payload: Record<string, any>) {
    this.pendingUpdate = payload;
    return this;
  }
  async maybeSingle() {
    if (this.pendingInsert) {
      return { data: this.pendingInsert[0] ?? null, error: null };
    }
    if (this.pendingUpdate) {
      const rows = this.matchRows();
      rows.forEach((row) => Object.assign(row, this.pendingUpdate));
      return { data: rows[0] ?? null, error: null };
    }
    const row = this.matchRows()[0] ?? null;
    return { data: row, error: null };
  }
  async then(resolve: any) {
    if (this.pendingInsert) return resolve({ data: this.pendingInsert, error: null });
    if (this.pendingUpdate) {
      const rows = this.matchRows();
      rows.forEach((row) => Object.assign(row, this.pendingUpdate));
      return resolve({ data: rows, error: null });
    }
    return resolve({ data: this.matchRows(), error: null });
  }
  private matchRows() {
    return (this.store[this.table] || []).filter((row) =>
      Object.entries(this.filters).every(([key, value]) => String((row as any)?.[key] ?? '') === String(value ?? ''))
      && Object.entries(this.lteFilters).every(([key, value]) => String(row[key]) <= String(value))
      && Object.entries(this.inFilters).every(([key, values]) =>
        values.some((value) => String((row as any)?.[key] ?? '') === String(value ?? ''))
      )
    );
  }
}

function createSupabaseMock(seed?: Partial<Record<string, any[]>>) {
  const store: Record<string, any[]> = {
    influencer_referrals: [],
    payout_ledger: [],
    payout_snapshots: [],
    order_money_ledger: [],
    orders: [],
    order_items: [],
    profiles: [],
    user_roles: [],
    ...(seed || {}),
  };
  const rpcCalls: Array<{ fn: string; payload: any }> = [];

  return {
    store,
    rpcCalls,
    from(table: string) {
      return new MockQuery(table, store);
    },
    async rpc(fn: string, payload: any) {
      if (fn === 'resolve_lifetime_affiliate_referrer') {
        const row = (store.lifetime_affiliate_fixture || []).find(candidate =>
          candidate.owner === payload.owner && candidate.attributed_at <= payload.as_of);
        return { data: row?.referrer ?? null, error: null };
      }
      rpcCalls.push({ fn, payload });
      if (fn === 'resolve_founding_purchase_attribution') {
        const row = (store.founding_attribution_fixture || []).find(candidate => candidate.order === payload.p_order_id);
        return { data: row?.referrer ?? null, error: row?.error ?? null };
      }
      if (fn === 'record_explicit_v3_finalization') {
        const configured=store.atomic_fixture?.[0];
        if(configured?.error)return {data:null,error:{message:'synthetic atomic failure'}};
        if(configured?.review)return {data:{review_required:true,review_reason:'terminal-or-disputed-order'},error:null};
        return {data:{ledger_id:'atomic-fixture',money_row_count:payload.p_money_rows.length},error:null};
      }
      if (fn === 'record_paypal_order_finalization') {
        store.payout_ledger.push({
          id: 'ledger-1',
          order_id: payload.p_order_id,
          hold_release_at: payload.p_hold_release_at,
          status: payload.p_ledger_totals?.status || 'PENDING_HOLD',
        });
        store.payout_snapshots.push(
          ...((payload.p_snapshots || []).map((snapshot: any, index: number) => ({
            id: `snapshot-${index + 1}`,
            order_id: payload.p_order_id,
            ledger_id: 'ledger-1',
            ...snapshot,
          })))
        );
      }
      return { data: { ok: true, ledger_id: 'ledger-1' }, error: null };
    },
  };
}

describe('finalizePayPalOrderPayment', () => {
  it('does not reopen a paid payout when a delayed payment callback arrives', async () => {
    const db = createSupabaseMock({
      orders: [{ id: 'order', status: 'shipped', payment_status: 'paid', provider_capture_id: 'capture' }],
      payout_snapshots: [{ id: 'snapshot', order_id: 'order', payee_user_id: 'seller', payee_role: 'SELLER', amount: 10, status: 'PAID' }],
      order_money_ledger: [{ id: 'money', order_id: 'order', source_key: 'seller', status: 'paid', net_amount: 10 }],
    });
    const before = JSON.stringify(db.store);
    const result = await finalizePayPalOrderPayment({ supabaseAdmin: db, orderId: 'order', providerOrderId: 'paypal', providerCaptureId: 'capture' });
    expect(result.preserved_payout_state).toBe(true);
    expect(JSON.stringify(db.store)).toBe(before);
    expect(db.rpcCalls).toHaveLength(0);
  });
  it.each([
    {status:'refunded',payment_status:'paid'},{status:'fulfilled',payment_status:'refund_pending'},
    {status:'voided',payment_status:'paid'},{status:'declined',payment_status:'paid'},
    {status:'fulfilled',payment_status:'chargeback'},{status:'fulfilled',payment_status:'paid',dispute_status:'OPEN'},
  ])('terminal or disputed persisted state never posts new referral, even on forced replay: %j',async fields=>{
    for(const historical of [false,true]){
      const frozen={id:'order',provider_capture_id:'capture',marketplace_pricing_version:'marketplace-order-v3',
        marketplace_buyer_referrer_id:'historically-frozen',founding_auto_attribution_v1:historical,...fields};
      const db=createSupabaseMock({orders:[frozen],payout_snapshots:historical?[{id:'old-snapshot',order_id:'order',payee_role:'INFLUENCER',amount:1,status:'PAID'}]:[]});
      const before=JSON.stringify(db.store);
      const result=await finalizePayPalOrderPayment({supabaseAdmin:db,orderId:'order',providerOrderId:'paypal',providerCaptureId:'capture',forceRepair:true});
      expect(result).toMatchObject({ok:false,preserved_payout_state:true,review_required:true});
      expect(db.rpcCalls).toEqual([]);
      expect(JSON.stringify(db.store)).toBe(before);
    }
  });
  it('pays the saved recruiter once and does not grant self-referral credit for an influencer role', async () => {
    const db = createSupabaseMock({
      orders: [{ id: 'order', buyer_id: 'buyer', seller_id: 'seller', partner_id: 'affiliate', influencer_id: 'recruiter', currency: 'USD', subtotal_listing: 0.93, tax_amount: 0.07, shipping_amount: 0, total_charged: 1 }],
      order_items: [{ id: 'item', order_id: 'order', quantity: 1, product_id: 'product', seller_ask_amount: 0.1,
        computed_listing_price: 0.93, affiliate_payout_amount: 0.1, influencer_allocation_amount: 0.04,
        platform_fee_amount: 0.05, paypal_processing_allowance: 0.64, product_title_snapshot: 'Beezio $1 Checkout Test' }],
      profiles: [{ id: 'seller', recruited_by_influencer_id: 'recruiter' }, { id: 'affiliate', role: 'influencer' }],
      influencer_referrals: [{ recruited_profile_id: 'seller', recruited_role: 'seller', influencer_profile_id: 'recruiter' }],
    });
    await finalizePayPalOrderPayment({ supabaseAdmin: db, orderId: 'order', providerOrderId: 'paypal',
      providerCaptureId: 'capture', paidAt: '2026-10-04T12:00:00Z', paypalFeeAmount: 0.32 });
    const influencers = db.store.order_money_ledger.filter(row => row.payee_type === 'influencer');
    expect(influencers.map(row => [row.payee_id,row.net_amount])).toEqual([['recruiter',0.02]]);
    expect(db.store.order_money_ledger.find(row => row.payee_type === 'affiliate').net_amount).toBe(0.1);
    expect(db.store.order_money_ledger.find(row => row.payee_type === 'beezio').net_amount).toBe(0.39);
  });
  it('corrects older dashboard allocations and remains stable when retried', async () => {
    const db = createSupabaseMock({
      transactions: [{ id: 'tx', order_id: 'order', status: 'completed' }],
      payment_distributions: [{ id: 'platform', order_id: 'order', recipient_type: 'platform', recipient_id: null, amount: 0.49, percentage: 52.69, status: 'pending' }],
      platform_revenue: [{ id: 'revenue', transaction_id: 'tx', amount: 0.49 }],
    });
    const input = { supabaseAdmin: db, orderId: 'order', sellerId: 'seller', partnerId: 'affiliate', influencerTotal: 0.04,
      influencerPayeeIds: ['one','two'], influencerPayees: [{ id: 'one', amount: 0.01 }, { id: 'two', amount: 0.03 }],
      subtotalListing: 0.93, totalCharged: 1, sellerEarnings: 0.1, partnerEarnings: 0.1, beezioProfit: 0.37,
      currency: 'USD', holdReleaseAt: '2026-10-18T12:00:00Z', paidAt: '2026-10-04T12:00:00Z', providerCaptureId: 'capture' };
    await mirrorOrderToLegacyFinance(input);
    await mirrorOrderToLegacyFinance(input);
    expect(db.store.payment_distributions).toHaveLength(5);
    expect(db.store.payment_distributions.find(row => row.recipient_type === 'platform').amount).toBe(0.37);
    expect(db.store.payment_distributions.filter(row => row.recipient_type === 'influencer').map(row => row.amount)).toEqual([0.01,0.03]);
    expect(db.store.platform_revenue[0].amount).toBe(0.37);
  });
  it('reconciles the complete ledger for a duplicate webhook instead of returning a false success', async () => {
    const supabase = createSupabaseMock({
      orders: [
        {
          id: 'order-1',
          status: 'shipped',
          seller_id: 'seller-1',
          partner_id: null,
          influencer_id: null,
          currency: 'USD',
          subtotal_listing: 100,
          shipping_amount: 0,
          tax_amount: 0,
          total_charged: 100,
        },
      ],
      order_items: [
        {
          id: 'item-1',
          order_id: 'order-1',
          quantity: 1,
          product_id: 'product-1',
          variant_id: null,
          seller_ask_amount: 100,
          partner_rate: 0,
          computed_listing_price: 100,
          product_title_snapshot: 'Frozen product',
          products: { title: 'Edited product' },
        },
      ],
      profiles: [
        { id: 'seller-1', role: 'seller', primary_role: 'seller' },
      ],
      payout_ledger: [
        { id: 'ledger-1', order_id: 'order-1', status: 'PENDING_HOLD', hold_release_at: '2026-04-10T12:00:00.000Z' },
      ],
      payout_snapshots: [
        { id: 'snap-1', order_id: 'order-1', ledger_id: 'ledger-1', payee_user_id: 'seller-1', payee_role: 'SELLER', amount: 100, status: 'PENDING_HOLD', hold_release_at: '2026-04-10T12:00:00.000Z' },
      ],
      order_money_ledger: [
        { id: 'money-1', order_id: 'order-1' },
      ],
    });

    const result = await finalizePayPalOrderPayment({
      supabaseAdmin: supabase,
      orderId: 'order-1',
      providerOrderId: 'paypal-order-1',
      providerCaptureId: 'capture-1',
      paidAt: '2026-03-27T12:00:00.000Z',
    });

    expect(result.idempotent).toBe(true);
    expect(result.repaired).toBe(true);
    expect(supabase.rpcCalls).toHaveLength(0);
    expect(supabase.store.orders[0].status).toBe('shipped');
    expect(supabase.store.orders[0].total_charged).toBe(100);
    expect(supabase.store.payout_snapshots).toHaveLength(1);
    expect(supabase.store.order_money_ledger.length).toBeGreaterThan(1);
  });

  it('builds frozen payee snapshots and sends them through the RPC payload', async () => {
    const supabase = createSupabaseMock({
      orders: [
        {
          id: 'order-1',
          seller_id: 'seller-1',
          partner_id: 'partner-1',
          influencer_id: null,
          currency: 'USD',
          subtotal_listing: 120,
          shipping_amount: 0,
          tax_amount: 0,
          total_charged: 120,
        },
      ],
      order_items: [
        {
          id: 'item-1',
          order_id: 'order-1',
          quantity: 1,
          product_id: 'product-1',
          variant_id: 'variant-1',
          seller_ask_amount: 100,
          partner_rate: 0.1,
          computed_listing_price: 120,
          products: { title: 'Standard product' },
        },
      ],
      profiles: [
        { id: 'seller-1', recruited_by_influencer_id: 'influencer-1', role: 'seller', primary_role: 'seller' },
        { id: 'partner-1', recruited_by_influencer_id: 'influencer-2', role: 'partner', primary_role: 'partner' },
      ],
      influencer_referrals: [
        { recruited_profile_id: 'seller-1', recruited_role: 'seller', influencer_profile_id: 'influencer-1' },
        { recruited_profile_id: 'partner-1', recruited_role: 'affiliate', influencer_profile_id: 'influencer-2' },
      ],
    });

    const result = await finalizePayPalOrderPayment({
      supabaseAdmin: supabase,
      orderId: 'order-1',
      providerOrderId: 'paypal-order-1',
      providerCaptureId: 'capture-1',
      paidAt: '2026-03-27T12:00:00.000Z',
    });

    expect(result.idempotent).toBe(false);
    expect(supabase.rpcCalls).toHaveLength(1);
    expect(supabase.rpcCalls[0].fn).toBe('record_paypal_order_finalization');
    expect(supabase.rpcCalls[0].payload.p_snapshots).toHaveLength(4);
    expect(supabase.rpcCalls[0].payload.p_snapshots.every((row: any) => row.provider_capture_id === 'capture-1')).toBe(true);
    expect(supabase.rpcCalls[0].payload.p_snapshots.every((row: any) => row.hold_release_at === row.snapshot_json.hold_release_at)).toBe(true);
    expect(
      supabase.rpcCalls[0].payload.p_snapshots.filter((row: any) => row.payee_role === 'INFLUENCER')
    ).toHaveLength(2);
  });
});


describe('buyer ambassadors use the existing payout system', () => {
  it.each(['buyer', 'seller', 'affiliate'] as const)('credits a buyer ambassador for a referred %s transaction', async recruitedRole => {
    const pricing = computeFixedTierPricing({ sellerPayout: 30, affiliatePayout: 5, shippingIncluded: 6 });
    const recruitedId = recruitedRole === 'buyer' ? 'shopper' : recruitedRole;
    const db = createSupabaseMock({
      orders: [{ id: 'order', buyer_id: 'shopper', seller_id: 'seller', partner_id: 'affiliate', currency: 'USD', created_at: '2026-11-14T12:00:00Z', subtotal_listing: pricing.finalAdvertisedPrice * 2, shipping_amount: 0, tax_amount: 0 }],
      order_items: [{ id: 'item', order_id: 'order', product_id: 'product', quantity: 2, seller_ask_amount: 30, computed_listing_price: pricing.finalAdvertisedPrice, affiliate_payout_amount: 5, shipping_reserve_amount: 6, influencer_allocation_amount: pricing.influencerAllocation, platform_fee_amount: pricing.platformFee, paypal_processing_allowance: pricing.paypalProcessingAllowance }],
      profiles: [{ id: 'buyer-ambassador', user_id: 'buyer-ambassador', role: 'buyer', primary_role: 'buyer' }],
      user_roles: [{ user_id: 'buyer-ambassador', role: 'buyer', is_active: true }],
      influencer_referrals: [{ recruited_profile_id: recruitedId, recruited_role: recruitedRole, influencer_profile_id: 'buyer-ambassador', created_at: '2026-11-13T12:00:00Z' }],
    });
    await finalizePayPalOrderPayment({ supabaseAdmin: db, orderId: 'order', providerOrderId: 'paypal', providerCaptureId: 'capture', paidAt: '2026-11-14T12:00:00Z' });
    const payload = db.rpcCalls.find(call => call.fn === 'record_paypal_order_finalization')!.payload;
    expect(payload.p_snapshots.find((row: any) => row.payee_user_id === 'buyer-ambassador')).toMatchObject({ payee_role: 'INFLUENCER', amount: recruitedRole === 'buyer' ? 0.5 : pricing.influencerAllocation, status: 'PENDING_HOLD' });
    expect(payload.p_ledger_totals.seller_earnings).toBe(72);
    expect(payload.p_ledger_totals.partner_earnings).toBe(10);
    expect(db.store.user_roles).toEqual([{ user_id: 'buyer-ambassador', role: 'buyer', is_active: true }]);
    const before = db.store.order_money_ledger.length;
    await finalizePayPalOrderPayment({ supabaseAdmin: db, orderId: 'order', providerOrderId: 'paypal', providerCaptureId: 'capture' });
    expect(db.store.order_money_ledger).toHaveLength(before);
  });
});

it('uses pre-order permanent buyer attribution without changing seller or product affiliate earnings', async () => {
  const pricing = computeFixedTierPricing({ sellerPayout: 30, affiliatePayout: 5, shippingIncluded: 6 });
  const db = createSupabaseMock({
    orders: [{ id: 'order', buyer_id: 'shopper', seller_id: 'seller', partner_id: 'affiliate', currency: 'USD',
      created_at: '2026-12-05T20:00:00Z', subtotal_listing: pricing.finalAdvertisedPrice, shipping_amount: 0, tax_amount: 0 }],
    order_items: [{ id: 'item', order_id: 'order', product_id: 'product', quantity: 1, seller_ask_amount: 30,
      computed_listing_price: pricing.finalAdvertisedPrice, affiliate_payout_amount: 5, shipping_reserve_amount: 6,
      influencer_allocation_amount: pricing.influencerAllocation, platform_fee_amount: pricing.platformFee,
      paypal_processing_allowance: pricing.paypalProcessingAllowance }],
    lifetime_affiliate_fixture: [
      { owner: 'shopper', referrer: 'later-click', attributed_at: '2026-12-05T20:10:00Z' },
      { owner: 'shopper', referrer: 'signup-agent', attributed_at: '2026-12-01T13:00:00Z' },
    ],
    influencer_referrals: [{ recruited_profile_id: 'shopper', recruited_role: 'buyer', influencer_profile_id: 'legacy-agent', created_at: '2026-12-01T13:00:00Z' }],
  });
  await finalizePayPalOrderPayment({ supabaseAdmin: db, orderId: 'order', providerOrderId: 'paypal', providerCaptureId: 'capture', paidAt: '2026-12-05T20:00:00Z' });
  const payload = db.rpcCalls.find(call => call.fn === 'record_paypal_order_finalization')!.payload;
  expect(payload.p_snapshots.find((row: any) => row.payee_user_id === 'signup-agent')).toMatchObject({
    payee_role: 'INFLUENCER', amount: 0.25, status: 'PENDING_HOLD',
  });
  expect(payload.p_snapshots.some((row: any) => ['later-click', 'legacy-agent'].includes(row.payee_user_id))).toBe(false);
  expect(payload.p_ledger_totals.seller_earnings).toBe(36);
  expect(payload.p_ledger_totals.partner_earnings).toBe(5);
});

describe('a founding purchase through the PayPal finalizer', () => {
  const paidAt = '2026-12-09T02:03:00Z';
  const order = {id:'order',buyer_id:'buyer',seller_id:'seller',partner_id:'affiliate',currency:'USD',
    marketplace_pricing_version:'marketplace-order-v3',marketplace_order_processing_cents:200,
    marketplace_seller_referrer_id:'seller-agent',founding_auto_attribution_v1:true,
    payment_provider:'PAYPAL',provider_order_id:'paypal',status:'created',payment_status:'unpaid',
    subtotal_listing:45,total_charged:45,shipping_amount:0,tax_amount:0};
  const item = {id:'line',order_id:'order',product_id:'catalog-item',quantity:2,
    seller_ask_amount:20,computed_listing_price:20,affiliate_payout_amount:2,shipping_reserve_amount:0,
    platform_fee_amount:0,paypal_processing_allowance:0,product_title_snapshot:'Physical product'};
  it('routes verified first capture evidence, paying the first order and separate seller referrer once', async () => {
    const db=createSupabaseMock({orders:[{...order}],order_items:[item],
      founding_attribution_fixture:[{order:'order',referrer:'seller'}]});
    await finalizePayPalOrderPayment({supabaseAdmin:db,orderId:'order',providerOrderId:'paypal',
      providerCaptureId:'verified-capture',paidAt,paypalFeeAmount:2,completedCaptureEvidence:{amount:45,currency:'USD'}});
    expect(db.rpcCalls.find(call=>call.fn==='resolve_founding_purchase_attribution')?.payload).toEqual({
      p_order_id:'order',p_provider_order_id:'paypal',p_capture_id:'verified-capture',p_paid_at:paidAt,
      p_capture_amount:45,p_capture_currency:'USD',
    });
    expect(db.store.order_money_ledger.filter(row=>row.payee_type==='influencer')
      .map(row=>[row.payee_id,row.net_amount])).toEqual([['seller',1],['seller-agent',0.5]]);
    expect(db.store.order_money_ledger.find(row=>row.payee_type==='affiliate')?.net_amount).toBe(4);
    const count=db.store.order_money_ledger.length;
    await finalizePayPalOrderPayment({supabaseAdmin:db,orderId:'order',providerOrderId:'paypal',
      providerCaptureId:'verified-capture',paidAt,paypalFeeAmount:2});
    expect(db.store.order_money_ledger).toHaveLength(count);
  });
  it('keeps an existing signup-link buyer referrer separate from the seller referral on one V3 capture', async () => {
    const db=createSupabaseMock({orders:[{...order,marketplace_buyer_referrer_id:'signup-referrer'}],order_items:[item],
      founding_attribution_fixture:[{order:'order',referrer:'signup-referrer'}]});
    const params={supabaseAdmin:db,orderId:'order',providerOrderId:'paypal',providerCaptureId:'signup-link-capture',paidAt,
      paypalFeeAmount:2,completedCaptureEvidence:{amount:45,currency:'USD'}};
    await finalizePayPalOrderPayment(params);
    await finalizePayPalOrderPayment(params);
    expect(db.store.order_money_ledger.filter(row=>row.payee_type==='influencer')
      .map(row=>[row.payee_id,row.net_amount])).toEqual([['signup-referrer',1],['seller-agent',0.5]]);
  });
  it('reconciles a zero-fee capture using its saved quote, with Beezio funding referrals', async () => {
    const db=createSupabaseMock({orders:[{...order,marketplace_order_platform_fee_cents:0,subtotal_listing:42,total_charged:42}],
      order_items:[item],founding_attribution_fixture:[{order:'order',referrer:'seller'}]});
    await finalizePayPalOrderPayment({supabaseAdmin:db,orderId:'order',providerOrderId:'paypal',
      providerCaptureId:'verified-waived-capture',paidAt,paypalFeeAmount:2,completedCaptureEvidence:{amount:42,currency:'USD'}});
    expect(db.store.order_money_ledger.find(row=>row.payee_type==='beezio')).toMatchObject({gross_amount:0,net_amount:-1.5});
    expect(db.store.order_money_ledger.filter(row=>row.payee_type==='influencer').map(row=>row.net_amount)).toEqual([1,0.5]);
    expect(db.store.order_money_ledger.reduce((sum,row)=>sum+Math.round(row.net_amount*100),0)).toBe(4200);
  });
  it('fails before any accounting writes if payment evidence cannot be validated', async () => {
    const db=createSupabaseMock({orders:[{...order}],order_items:[item],
      founding_attribution_fixture:[{order:'order',error:{message:'Matching capture required'}}]});
    await expect(finalizePayPalOrderPayment({supabaseAdmin:db,orderId:'order',providerOrderId:'paypal',
      providerCaptureId:'unverified-capture',paidAt})).rejects.toThrow('Matching capture required');
    expect(db.rpcCalls.filter(call=>call.fn==='record_paypal_order_finalization')).toHaveLength(0);
    expect(db.store.order_money_ledger).toHaveLength(0);
  });
  it('new marked explicit V3 routes only through the atomic canonical RPC, no historical mirror/fallback',async()=>{
    for(const mode of ['success','failure','review']){
      const db=createSupabaseMock({orders:[{...order,founding_auto_attribution_v1:false,
        explicit_referral_snapshot_v1:true,marketplace_seller_referrer_id:null,marketplace_buyer_referrer_id:null}],
        order_items:[item],atomic_fixture:[{error:mode==='failure',review:mode==='review'}]});
      const before=JSON.stringify(db.store);
      const request=finalizePayPalOrderPayment({supabaseAdmin:db,orderId:'order',providerOrderId:'paypal',
        providerCaptureId:'verified-capture',paidAt,paypalFeeAmount:2,completedCaptureEvidence:{amount:45,currency:'USD'}});
      if(mode==='failure')await expect(request).rejects.toThrow('requires review');
      else if(mode==='review')expect(await request).toMatchObject({ok:false,review_required:true});
      else expect(await request).toMatchObject({ok:true,legacy_finance:{skipped:true,reason:'explicit_v3_canonical_only'}});
      expect(db.rpcCalls.map(row=>row.fn)).toEqual(['record_explicit_v3_finalization']);
      const payload=db.rpcCalls[0].payload;
      expect(payload.p_money_rows.filter((row:any)=>row.payee_type==='influencer')).toEqual([]);
      expect(payload.p_snapshots.filter((row:any)=>row.payee_role==='INFLUENCER')).toEqual([]);
      expect(JSON.stringify(db.store)).toBe(before);
    }
  });
  it('does not invoke the new resolver for v3 orders frozen without the opt-in marker', async () => {
    const db=createSupabaseMock({orders:[{...order,founding_auto_attribution_v1:false}],order_items:[item]});
    await finalizePayPalOrderPayment({supabaseAdmin:db,orderId:'order',providerOrderId:'paypal',
      providerCaptureId:'verified-capture',paidAt,paypalFeeAmount:2});
    expect(db.rpcCalls.filter(call=>call.fn==='resolve_founding_purchase_attribution')).toHaveLength(0);
  });
});
