import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHOWCASE_ONLY_TAG } from '../../shared/productListingMode';
import CanonicalProductCard from './ProductCardCanonical';

const account = vi.hoisted(() => ({ role: 'buyer', payments: true }));
vi.mock('../utils/freeHostingSignup', () => ({ get paymentsAvailable() { return account.payments; } }));
vi.mock('../contexts/AuthContextMultiRole', () => ({
  useAuth: () => ({
    user: { id: 'account-id' },
    currentRole: account.role,
    hasRole: (role: string) => role === account.role,
  }),
}));
vi.mock('../contexts/CartContext', () => ({ useCart: () => ({ addToCart: vi.fn() }) }));
vi.mock('../lib/supabase', () => ({ supabase: {}, supabaseUrl: 'https://test.supabase.co' }));
vi.mock('./AddToAffiliateStoreButton', () => ({ default: () => <button>Add to affiliate store</button> }));
vi.mock('./AddToSellerStoreButton', () => ({ default: () => <button>Add to seller store</button> }));

const product = {
  id: 'product-id',
  title: 'Vintage lamp',
  price: 29.99,
  is_active: true,
  is_promotable: true,
  affiliate_enabled: true,
  commission_type: 'flat_rate' as const,
  flat_commission_amount: 8,
};

function renderCard(businessView: boolean, overrides = {}, viewMode: 'grid' | 'list' = 'grid', location = '/marketplace', ctaMode: 'marketplace' | 'storefront' = 'marketplace') {
  return renderToStaticMarkup(
    <StaticRouter location={location}>
      <CanonicalProductCard product={{ ...product, ...overrides }} viewMode={viewMode} businessView={businessView} ctaMode={ctaMode} />
    </StaticRouter>,
  );
}

describe('marketplace card account views', () => {
  beforeEach(() => {
    account.role = 'buyer';
    account.payments = true;
    vi.stubGlobal('window', { location: { origin: 'https://beezio.co' } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps business options hidden from a buyer even if the view is requested', () => {
    const markup = renderCard(true);
    expect(markup).toContain('Add to Cart');
    expect(markup).toContain('Copy post');
    expect(markup).not.toContain('per sale');
    expect(markup).not.toContain('Promote this product');
    expect(markup).not.toContain('Add to affiliate store');
  });

  it('shows the verified product storefront link separately from product and share controls', () => {
    account.payments=false; const markup=renderCard(false,{storefront_slug:'verified-shop',business_page_slug:'old-account'});
    expect(markup).toContain('href="/store/verified-shop"'); expect(markup).toContain('Visit seller’s store');
    expect(markup).toContain('href="/product/product-id"'); expect(markup).toContain('Copy post'); expect(markup).not.toMatch(/Add to Cart|Buy Now/);
    expect(renderCard(false,{storefront_slug:'verified-shop',local_listing_standalone:true})).not.toContain('href="/store/verified-shop"');
  });
  it('keeps product discovery but removes purchase actions while payments are disabled', () => {
    account.payments = false;
    const html = renderCard(false);
    expect(html).toContain('Vintage lamp');
    expect(html).not.toMatch(/Add to Cart|Buy Now/);
  });

  it('shows affiliate tools only when the affiliate opens the business view', () => {
    account.role = 'affiliate';
    expect(renderCard(false)).not.toContain('per sale');
    const markup = renderCard(true);
    expect(markup).toContain('Earn $8.00 per sale');
    expect(markup).toContain('Promote this product');
    expect(markup).toContain('Add to affiliate store');
  });

  it('carries an explicit buyer view into product links', () => {
    account.role = 'affiliate';
    expect(renderCard(false, {}, 'grid', '/marketplace?view=buyer')).toContain('href="/product/product-id?view=buyer"');
  });

  it.each(['grid', 'list'] as const)('shows shipping and review details in %s view', (viewMode) => {
    const markup = renderCard(false, { price: 35, shipping_cost: 5, average_rating: 4.5, review_count: 2 }, viewMode);
    expect(markup).toContain('$30.00');
    expect(markup).toContain('+ $5.00 shipping');
    expect(markup).toContain('4.5 out of 5 (2)');
  });

  it('distinguishes eligible shipping offers and hides digital items', () => {
    expect(renderCard(false, { shipping_cost: 0 })).toContain('Free shipping');
    expect(renderCard(false, { is_digital: true, shipping_cost: 0 })).toBe('');
    expect(renderCard(false, { source_platform: 'supplyline_plus', shipping_cost: 0 })).toContain('See shipping by option');
    expect(renderCard(false, { average_rating: 5, review_count: 0 })).not.toContain('out of 5');
  });

  it('renders a showcased item only in its storefront, with no cart or promoter action', () => {
    const listing = { tags: [SHOWCASE_ONLY_TAG], status: 'store_only', price: 0, stock_quantity: 0 };
    expect(renderCard(true, listing)).toBe('');
    const markup = renderCard(true, listing, 'grid', '/store/acme', 'storefront');
    expect(markup).toContain('Showcase only');
    expect(markup).toContain('/store/acme/product/product-id');
    expect(markup).not.toMatch(/Buy Now|Add to Cart|Promote this product|\$0\.00/);
  });

  it('honors a seller’s affiliate opt-out in the business view', () => {
    account.role = 'affiliate';
    const markup = renderCard(true, { affiliate_enabled: false });
    expect(markup).not.toContain('per sale');
    expect(markup).not.toContain('Promote this product');
    expect(markup).not.toContain('Add to affiliate store');
  });
});
