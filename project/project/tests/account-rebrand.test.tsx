import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import BeezioHeader from '../src/components/BeezioHeader';
import StorefrontBuyerShell from '../src/components/storefront/StorefrontBuyerShell';
import DashboardTaskNav from '../src/components/DashboardTaskNav';

vi.mock('../src/contexts/AuthContextMultiRole', () => ({ useAuth: () => ({ user: null, profile: null, userRoles: [], signOut: vi.fn() }) }));
vi.mock('../src/contexts/CartContext', () => ({ useCart: () => ({ getTotalItems: () => 0 }) }));
const render = (node: React.ReactNode, url = '/') => renderToStaticMarkup(<MemoryRouter initialEntries={[url]}>{node}</MemoryRouter>);

describe('Main Street account chrome', () => {
  it('shows the new platform brand, while signed-out shoppers retain login, signup, search, and cart', () => {
    const html = render(<BeezioHeader count={0} />, '/auth/login');
    expect(html).toContain('bz-main-street-header');
    expect(html).toContain('Shop Local. Sell Everywhere.');
    expect(html).not.toContain('Sell. Share. Earn.');
    expect(html).toContain('href="/auth/login"');
    expect(html).toContain('href="/join"');
    expect(html).toContain('href="/cart"');
    expect(html).toContain('Search Beezio products');
    expect(html).not.toContain('href="/business/products/add"');
  });
  it('keeps existing business actions and account menu available in the new header', () => {
    const html = render(<BeezioHeader count={0} signedIn hasBusinessAccess accountName="QA Merchant" />, '/business');
    expect(html).toContain('Business Center');
    expect(html).toContain('href="/business/products/add"');
    expect(html).toContain('href="/business?tab=orders"');
    expect(html).toContain('href="/business?tab=financials"');
    expect(html).toContain('Account menu');
    expect(html).toContain('href="/account"');
  });
  it('does not give buyer-only accounts business navigation', () => {
    const html = render(<BeezioHeader count={1} signedIn hasBusinessAccess={false} />, '/account');
    expect(html).toContain('href="/account"');
    expect(html).not.toContain('href="/business/products/add"');
    expect(html).toContain('aria-label="Cart, 1 items"');
  });
  it('applies the platform account brand for generic shopper accounts', () => {
    const html = render(<StorefrontBuyerShell branding={{ kind: 'generic', name: 'Beezio', homePath: '/marketplace' }}>QA content</StorefrontBuyerShell>, '/account');
    expect(html).toContain('bz-main-street-shopper-header');
    expect(html).toContain('href="/marketplace"');
    expect(html).toContain('aria-label="Shopper navigation"');
    expect(html).not.toContain('aria-label="Store shopping"');
  });
  it('avoids a duplicate platform header on the generic shopper sign-in screen', () => {
    const html = render(<StorefrontBuyerShell branding={{ kind: 'generic', name: 'Beezio', homePath: '/marketplace' }}>QA content</StorefrontBuyerShell>, '/account/login');
    expect(html).toContain('bz-account-entry');
    expect(html).not.toContain('bz-main-street-shopper-header');
    expect(html).toContain('QA content');
  });
  it('preserves the independent storefront identity and return path', () => {
    const html = render(<StorefrontBuyerShell branding={{ kind: 'store', name: 'QA Shop', logoUrl: '/logo.png', homePath: '/store/qa-shop' } as any}>QA content</StorefrontBuyerShell>, '/account');
    expect(html).toContain('QA Shop');
    expect(html).toContain('src="/logo.png"');
    expect(html).toContain('href="/store/qa-shop"');
    expect(html).not.toContain('bz-main-street-shopper-header');
  });
  it('keeps dashboard task links and selected state intact', () => {
    const html = render(<DashboardTaskNav label="Business navigation" primary={[{ label: 'Products', to: '/business?tab=products', active: true }, { label: 'Orders', to: '/business?tab=orders' }]} />);
    expect(html).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/business\?tab=products"/);
    expect(html).toContain('href="/business?tab=orders"');
  });
});
