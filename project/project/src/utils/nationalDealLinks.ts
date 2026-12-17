export function legacyNationalCouponTarget(search: string, hash: string): string | null {
  const coupon = new URLSearchParams(search).get('coupon');
  if (coupon) return '/national-deals?' + new URLSearchParams({ coupon });
  return hash === '#national-coupons' ? '/national-deals' : null;
}
