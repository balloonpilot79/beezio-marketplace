import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import AboutPage from '../src/pages/AboutPage';
import BusinessLandingPage from '../src/pages/BusinessLandingPage';
import FrontDoorPage from '../src/pages/FrontDoorPage';
import landingPages from '../shared/publicLandingPages.json';
import { townSearchData } from '../shared/townSeo';

vi.mock('../src/contexts/AuthContextMultiRole', () => ({ useAuth: () => ({ user: null, profile: null, userRoles: [], hasRole: () => false }) }));
vi.mock('../src/hooks/useResolvedShoppingArea', () => ({ useResolvedShoppingArea: () => ({area:null,approximate:false}) }));
vi.mock('../src/lib/supabase', () => ({ supabase: {}, supabaseUrl: 'https://example.invalid', supabaseAnonKey: 'isolated-preview', isSupabaseConfigured: false }));
const render = (node: React.ReactNode, path = '/') => renderToStaticMarkup(<StaticRouter location={path}>{node}</StaticRouter>);

describe('Main Street public marketing', () => {
  it('explains shopping, merchant ownership, advertising and the chamber contact', () => {
    const html = render(<AboutPage />, '/about');
    for (const text of ['Bringing Business Back to Main Street','Shop Local. Sell Everywhere.','Your town at your fingertips','Local advertising','One national marketplace','Coming to your town soon','support@beezio.co']) expect(html).toContain(text);
    expect(html).not.toContain('A modern marketplace for physical goods');
    expect(html).toContain('mailto:support@beezio.co?subject=Main%20Street%20Chamber%20Partnership');
  });
  it('keeps legacy program account terms and login available without public recruitment claims', () => {
    for (const audience of ['affiliate','influencer'] as const) {
      const html = render(<BusinessLandingPage audience={audience} />);
      expect(html).toContain('Existing account and program information');
      expect(html).toContain('/legal/influencer-terms');
      expect(html).toContain('/auth/login?audience=business');
      expect(html).not.toContain('/signup?role=affiliate');
    }
  });
  it('uses consistent metadata for the marketing pages', () => {
    for (const path of ['/','/about','/sell','/earn','/sellers','/how-it-works','/pricing','/faq'] as const) {
      expect(landingPages[path].description).not.toMatch(/affiliate|fundrais|ambassador/i);
      expect(landingPages[path].links.some(([,url]) => url === '/sell' || url === '/marketplace')).toBe(true);
    }
  });
  it('honestly describes thin towns and prioritizes real local dining and shopping in previews', () => {
    const town = { schema:1, slug:'test-ia',state:'IA',name:'Test',rows:[['Car shop','automotive',''],['Cafe','restaurants',''],['Gift shop','retail','']] };
    const info = townSearchData('test-ia',town)!;
    expect(info.description).toContain('Cafe and Gift shop');
    expect(info.description).not.toContain('Car shop');
    expect(info.noindex).toBe(true);
    const empty = townSearchData('test-ia', {...town,rows:[]})!;
    expect(empty.content).toContain('Coming to your town soon');
    expect(empty.noindex).toBe(true);
  });
});
