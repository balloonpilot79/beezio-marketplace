import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parsePath, Route, Routes, StaticRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHOWCASE_ONLY_TAG } from '../../shared/productListingMode';
import ProductDetailPage from './ProductDetailPage';

const account = vi.hoisted(() => ({ role: 'affiliate' }));
vi.mock('../contexts/AuthContextMultiRole', () => ({
  useAuth: () => ({
    user: account.role ? { id: 'account-id' } : null,
    currentRole: account.role,
    hasRole: (role: string) => role === account.role,
  }),
}));
vi.mock('../contexts/CartContext', () => ({ useCart: () => ({}) }));
vi.mock('../lib/supabase', () => ({ supabase: {}, supabaseUrl: 'https://test.supabase.co' }));
vi.mock('../components/AddToAffiliateStoreButton', () => ({ default: () => null }));
vi.mock('../components/AddToSellerStoreButton', () => ({ default: () => null }));

function renderProduct(url = '/product/product-id', overrides = {}) {
  const product = {
    id: 'product-id',
    title: 'Screwdriver set',
    price: 25.46,
    calculated_customer_price: 25.46,
    affiliate_payout_amount: 6.28,
    affiliate_enabled: true,
    is_promotable: true,
    is_active: true,
    ...overrides,
  };

  return renderToStaticMarkup(
    <StaticRouter location={{ ...parsePath(url), state: { product } }}>
      <Routes>
        <Route path="/product/:productId" element={<ProductDetailPage />} />
        <Route path="/:storeSlug/product/:productId" element={<ProductDetailPage />} />
      </Routes>
    </StaticRouter>,
  );
}

describe('product detail affiliate earnings', () => {
  beforeEach(() => {
    account.role = 'affiliate';
    const storage = { getItem: () => null };
    vi.stubGlobal('window', { location: { hostname: 'beezio.co', origin: 'https://beezio.co' }, sessionStorage: storage });
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('document', { cookie: '' });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows the saved payout on a marketplace product link without business navigation state', () => {
    const markup = renderProduct();
    expect(markup).toContain('$25.46');
    expect(markup).toContain('Earn $6.28 per sale');
  });

  it.each(['buyer', ''])('hides earnings for account role %j', (role) => {
    account.role = role;
    expect(renderProduct()).not.toContain('per sale');
  });

  it.each(['/product/product-id?view=buyer', '/supplylineplus/product/product-id'])(
    'hides earnings on %s even for a business account',
    (url) => expect(renderProduct(url)).not.toContain('per sale'),
  );

  it.each(['/product/product-id', '/acme/product/product-id'])('shows no purchase or promotion for a showcase at %s', url => {
    const markup = renderProduct(url, { tags: [SHOWCASE_ONLY_TAG], status: 'store_only', stock_quantity: 0 });
    expect(markup).toContain('Showcase only');
    expect(markup).not.toMatch(/Add to Cart|Buy Now|Earn \$|data-testid="product-detail-price"/);
  });

  it('honors the seller’s affiliate opt-out', () => {
    expect(renderProduct('/product/product-id', { affiliate_enabled: false })).not.toContain('per sale');
  });
});
