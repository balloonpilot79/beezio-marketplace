import { describe, expect, it } from 'vitest';
import { businessLocationIndex, businessSearchPage } from '../shared/directoryBusinessSeo';

describe('public business SEO', () => {
  const market = 'daytona-beach-fl';
  const version = 'f'.repeat(24);
  const listing = 'way-10';
  it('discovers only the current safe public location', () => {
    const index = { schema: 1, slug: market, version, listings: { 'way-10': ['services', 2, true] } };
    expect(businessLocationIndex(index, market, version, listing)).toEqual({ category: 'services', page: 2, indexable: true });
    expect(businessLocationIndex(index, market, 'old', listing)).toBeUndefined();
    expect(businessLocationIndex(index, market, version, 'way-1')).toBeNull();
  });
  it('uses escaped listing fields and clean canonical with the exact compatibility claim link', () => {
    const page = businessSearchPage(market, listing, { name: 'A & B Pest Control', city: 'Daytona Beach', state: 'FL', address: '12 Main', category: 'services', page: 2, directory: { category: 'Services' }, indexable: true, stable: true });
    expect(page?.content).toContain('A &amp; B Pest Control');
    expect(page?.content).toContain('category=services&amp;page=2');
    expect(page?.canonical).toBe('https://beezio.co/directory/fl/daytona-beach/way-10');
    expect(page?.noindex).toBe(false);
    expect(page?.schema?.['@type']).toBe('LocalBusiness');
    expect(businessSearchPage(market, listing, { name: 'Thin', city: 'Daytona Beach', state: 'FL' })?.noindex).toBe(true);
  });
});
