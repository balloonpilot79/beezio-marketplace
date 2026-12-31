import { describe, expect, it } from 'vitest';
import { normalizeGoogleReviewLink, readGoogleReviewLink } from './googleReviewLink';

describe('optional Google review link', () => {
  const maps = 'https://www.google.com/maps/search/?api=1&query=Christian%27s%20Ice%20Cream&query_place_id=ChIJZ0lX5b4f5ocR4oLH4jO6Knc';
  it('shows owner-selected listing only with explicit opt-in', () => {
    expect(readGoogleReviewLink({ show_google_reviews: true, google_reviews_url: maps })).toBe(maps);
    expect(readGoogleReviewLink({ google_reviews_url: maps })).toBeNull();
    expect(readGoogleReviewLink({ show_google_reviews: false, google_reviews_url: maps })).toBeNull();
    expect(readGoogleReviewLink({ show_google_reviews: true })).toBeNull();
  });
  it('accepts official Maps share URLs', () => {
    expect(normalizeGoogleReviewLink('https://maps.app.goo.gl/example')).toBe('https://maps.app.goo.gl/example');
    expect(normalizeGoogleReviewLink('https://g.page/example')).toBe('https://g.page/example');
  });
  it.each(['javascript:alert(1)', 'http://www.google.com/maps/place/test', 'https://www.google.com.evil.example/maps', 'https://www.google.com/url?q=https://example.com', 'https://user@google.com/maps', 'https://example.com/maps', 'https://www.google.com:444/maps', '', null])('rejects invalid or non-Maps input %s', value => {
    expect(normalizeGoogleReviewLink(value)).toBeNull();
  });
});
