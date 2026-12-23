// Jason approved this launch rate card on December 23, 2026.
// Amounts are USD cents, inclusive of normal payment-processing charges.
// These are approved *proposed* prices, not active checkout products.
export const launchPromotionRates = [
  { key: 'daily_deal', name: 'Daily Deal', termLabel: '1 day', cents: 500, days: 1, note: 'One 24-hour promotional placement.' },
  { key: 'daily_deal_week', name: 'Daily Deal', termLabel: '7 days', cents: 2000, days: 7, note: 'Seven days of promotional placement.' },
  { key: 'featured_business', name: 'Featured Business', termLabel: '7 days', cents: 1500, days: 7, note: 'Featured business placement for seven days.' },
  { key: 'featured_business_month', name: 'Featured Business', termLabel: '30 days', cents: 3900, days: 30, note: 'Featured business placement for 30 days.' },
  { key: 'monthly_business_plan', name: 'Monthly business package', termLabel: '30 days', cents: 4900, days: 30, note: '30 days Featured Business plus 4 single-day Daily Deal placements.' },
] as const;
export const launchListingRate = { freeActiveSlots: 5, additionalSlotCents: 200, billingPeriod: 'month' } as const;
export const launchListingKeys = ['property_visibility','rental_visibility','vehicle_visibility','private_home_visibility'] as const;
export function formatLaunchDollars(cents: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(cents / 100);
}
