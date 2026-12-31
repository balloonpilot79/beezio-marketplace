export function couponMerchantKey(value: string) {
  return value.normalize('NFKC').trim().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').toLowerCase();
}

export function couponMerchantOptions(deals: ReadonlyArray<{ merchant: string }>) {
  const groups = new Map<string, { key: string; label: string; count: number }>();
  for (const deal of deals) {
    const key = couponMerchantKey(deal.merchant);
    if (!key) continue;
    const current = groups.get(key);
    if (current) current.count++; else groups.set(key, { key, label: deal.merchant.trim(), count: 1 });
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
}
