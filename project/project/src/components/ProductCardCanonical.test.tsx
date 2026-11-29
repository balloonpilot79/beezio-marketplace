import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CanonicalProductCard from './ProductCardCanonical';

const account = vi.hoisted(() => ({ role: 'buyer' }));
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

function renderCard(businessView: boolean, overrides = {}, viewMode: 'grid' | 'list' = 'grid', location = '/marketplace') {
  return renderToStaticMarkup(
    <StaticRouter location={location}>
      <CanonicalProductCard product={{ ...product, ...overrides }} viewMode={viewMode} businessView={businessView} />
    </StaticRouter>,
  );
}

describe('marketplace card account views', () => {
  beforeEach(() => {
    account.role = 'buyer';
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

  it('distinguishes free shipping, digital delivery, and option-dependent shipping', () => {
    expect(renderCard(false, { shipping_cost: 0 })).toContain('Free shipping');
    expect(renderCard(false, { is_digital: true, shipping_cost: 0 })).toContain('Digital download');
    expect(renderCard(false, { source_platform: 'supplyline_plus', shipping_cost: 0 })).toContain('See shipping by option');
    expect(renderCard(false, { average_rating: 5, review_count: 0 })).not.toContain('out of 5');
  });

  it('honors a seller’s affiliate opt-out in the business view', () => {
    account.role = 'affiliate';
    const markup = renderCard(true, { affiliate_enabled: false });
    expect(markup).not.toContain('per sale');
    expect(markup).not.toContain('Promote this product');
    expect(markup).not.toContain('Add to affiliate store');
  });
});
