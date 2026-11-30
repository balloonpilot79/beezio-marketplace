import { describe, expect, it } from 'vitest';
import { validPremiumSetting, validTicketAuthorization } from './businessLaunchControls';

describe('business launch controls', () => {
  it('requires a proposed price for premium rollout review', () => {
    const draft = { feature_key: 'featured_business', proposed_price_cents: null, ready_for_launch: false } as const;
    expect(validPremiumSetting(draft)).toBe(true);
    expect(validPremiumSetting({ ...draft, ready_for_launch: true })).toBe(false);
    expect(validPremiumSetting({ ...draft, ready_for_launch: true, proposed_price_cents: 1200 })).toBe(true);
    expect(validPremiumSetting({ ...draft, proposed_price_cents: -300 })).toBe(false);
  });
  it('rejects expired and impossible ticket authorization dates', () => {
    const authorization = {
      seller_id: '27411317-4d50-4dd1-8fcb-d3702eec60f3',
      business_name: 'Example Venue',
      authorization_scope: 'Dec. 10 concert',
      verification_reference: 'Venue agreement',
      expires_on: '2026-12-10',
      active: true,
    };
    expect(validTicketAuthorization(authorization, '2026-11-30')).toBe(true);
    expect(validTicketAuthorization({ ...authorization, expires_on: '2026-02-30' }, '2026-01-01')).toBe(false);
    expect(validTicketAuthorization({ ...authorization, expires_on: '2026-11-29' }, '2026-11-30')).toBe(false);
  });
});
