import { describe, expect, it, vi } from 'vitest';
vi.mock('../lib/supabase', () => ({ supabase: {} }));
import { businessProfileTowns, businessProfileUrl } from './BusinessPublicProfileEditor';

describe('public business profile validation', () => {
  it('uses explicitly public HTTPS links without credentials', () => {
    expect(businessProfileUrl('')).toBe('');
    expect(businessProfileUrl('https://example.com/book')).toBe('https://example.com/book');
    for (const link of ['javascript:alert(1)', 'http://example.com', 'https://login:secret@example.com', 'https://example.com/a b']) {
      expect(() => businessProfileUrl(link)).toThrow();
    }
  });
  it('normalizes town states and rejects duplicates and more than four additional towns', () => {
    expect(businessProfileTowns('Fairfield, Iowa\nOrlando, fl')).toEqual([{ city: 'Fairfield', state: 'IA' }, { city: 'Orlando', state: 'FL' }]);
    expect(() => businessProfileTowns('Fairfield, Iowa\nfairfield, IA')).toThrow();
    expect(() => businessProfileTowns('A, IA\nB, IA\nC, IA\nD, IA\nE, IA')).toThrow();
  });
});
