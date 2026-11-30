const normalizeKey = (value: unknown) =>
  String(value || '').trim().toUpperCase().replace(/\s+/g, '');

const validRate = (value: unknown): number | null => {
  const rate = Number(value);
  return Number.isFinite(rate) && rate >= 0 && rate <= 1 ? rate : null;
};

export function resolveLocationTaxRate(params: {
  country?: unknown;
  state?: unknown;
  postalCode?: unknown;
  configuredRatesJson?: unknown;
  fallbackRate?: unknown;
  disabled?: boolean;
}): { rate: number; source: string } {
  if (params.disabled) return { rate: 0, source: 'disabled' };

  const country = normalizeKey(params.country || 'US');
  const state = normalizeKey(params.state);
  const postal = normalizeKey(params.postalCode).replace(/[^A-Z0-9-]/g, '');
  let configured: Record<string, unknown> = {};

  try {
    const parsed = typeof params.configuredRatesJson === 'string'
      ? JSON.parse(params.configuredRatesJson)
      : params.configuredRatesJson;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      configured = parsed as Record<string, unknown>;
    }
  } catch {
    configured = {};
  }

  const normalizedRates = new Map(
    Object.entries(configured).map(([key, value]) => [normalizeKey(key), value])
  );
  const candidates = [
    postal && state ? `${country}-${state}-${postal}` : '',
    state ? `${country}-${state}` : '',
    country,
  ].filter(Boolean);

  for (const key of candidates) {
    const rate = validRate(normalizedRates.get(key));
    if (rate !== null) return { rate, source: `location:${key}` };
  }

  return {
    rate: validRate(params.fallbackRate) ?? 0.07,
    source: 'configured_fallback',
  };
}

export function resolvePaidLocalOfferTax(params: {
  state?: string; zip?: string; city?: string; snowRemoval?: boolean; configuredRatesJson?: string; disabled?: boolean;
}): { rate: number; source: string } | null {
  if (params.snowRemoval && params.state === 'IA') return { rate: 0, source: 'iowa_snow_removal' };
  if (params.disabled || !params.state || !params.zip) return null;
  const tax = resolveLocationTaxRate({
    country: 'US', state: params.state, postalCode: params.zip, configuredRatesJson: params.configuredRatesJson,
  });
  if (tax.source === 'location:US-' + params.state + '-' + params.zip) return tax;
  if (params.state === 'IA' && params.zip === '52501' &&
      (!params.city || params.city.trim().toLowerCase() === 'ottumwa')) {
    return { rate: 0.07, source: 'ottumwa_pilot' };
  }
  return null;
}
