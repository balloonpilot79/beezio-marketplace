import { describe, expect, it } from 'vitest';
import { resolveLocationTaxRate, resolvePaidServiceTax } from './salesTax';

describe('resolveLocationTaxRate', () => {
  it('prefers postal, then state, then country tax configuration', () => {
    const rates = {
      'US-IL-60601': 0.1025,
      'US-IL': 0.0625,
      US: 0,
    };

    expect(resolveLocationTaxRate({
      country: 'us',
      state: 'il',
      postalCode: '60601',
      configuredRatesJson: rates,
    })).toEqual({ rate: 0.1025, source: 'location:US-IL-60601' });
    expect(resolveLocationTaxRate({
      country: 'US',
      state: 'IL',
      postalCode: '62901',
      configuredRatesJson: rates,
    })).toEqual({ rate: 0.0625, source: 'location:US-IL' });
  });

  it('uses the configured fallback or the seven-percent default', () => {
    expect(resolveLocationTaxRate({ fallbackRate: 0.07 })).toEqual({
      rate: 0.07,
      source: 'configured_fallback',
    });
    expect(resolveLocationTaxRate({ configuredRatesJson: 'invalid' }).rate).toBe(0.07);
    expect(resolveLocationTaxRate({ disabled: true, fallbackRate: 0.07 }).rate).toBe(0);
  });
});

describe('paid service taxes', () => {
  const florida = { state: 'FL', zip: '32114', kind: 'lawn_care' as const, productId: 'test-id' };

  it('supports a configured service tax outside Iowa and prefers a listing override', () => {
    const serviceRatesJson = JSON.stringify({ 'US-FL-32114:lawn_care': 0.064, 'US-FL-32114:test-id': 0 });
    expect(resolvePaidServiceTax({ ...florida, serviceRatesJson })).toEqual({ rate: 0, source: 'service:US-FL-32114:test-id' });
    expect(resolvePaidServiceTax({ ...florida, serviceRatesJson, productId: 'another-listing' })?.rate).toBe(0.064);
  });

  it('does not infer service tax from a retail rate, a different ZIP, or a missing value', () => {
    expect(resolvePaidServiceTax({ ...florida, legacyRatesJson: '{"US-FL-32114":0.07}' })).toBeNull();
    expect(resolvePaidServiceTax({ ...florida, serviceRatesJson: '{"US-FL-32115:lawn_care":0.07}' })).toBeNull();
    for (const value of [null, '', '0', -1]) {
      expect(resolvePaidServiceTax({ ...florida, serviceRatesJson: JSON.stringify({ 'US-FL-32114:lawn_care': value }) })).toBeNull();
    }
  });

  it('keeps the Iowa rules and requires a reviewed rate for snow removal elsewhere', () => {
    expect(resolvePaidServiceTax({ ...florida, kind: 'snow_removal' })).toBeNull();
    expect(resolvePaidServiceTax({ ...florida, state: 'IA', zip: '52501' })?.source).toBe('ottumwa_pilot');
    expect(resolvePaidServiceTax({ ...florida, state: 'IA', zip: '52501', kind: 'snow_removal' })?.rate).toBe(0);
    expect(resolvePaidServiceTax({ ...florida, state: 'IA', zip: '52501', kind: 'snow_removal', disabled: true })).toBeNull();
  });
});
