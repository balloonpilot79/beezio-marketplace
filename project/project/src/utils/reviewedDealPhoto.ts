type Photo = { url: string; alt: string; source?: string; credit?: string; license?: string; licenseLabel?: string };
type CouponArt = Photo & { logo: string; source: string; credit: string };
const folder = '/daytona-market/national-coupon/';
const commons = (file: string) => 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(file);
const couponArt: Record<string, CouponArt> = {
  'mcd-medium-fries': { url: '/daytona-market/mcd-medium-fries-reviewed.webp', alt: 'McDonald’s medium fries, representative photo',
    source: commons("McDonald's_Medium_Size_French_Fries.jpg"), credit: '_BuBBy_ · resized',
    license: 'https://creativecommons.org/licenses/by/2.0/', licenseLabel: 'CC BY 2.0', logo: folder + 'mcd-logo.svg' },
  'wendys-friday-fries': { url: folder + 'wendy-food.webp', alt: 'French fries, representative photo',
    source: commons('French_fries.jpeg'), credit: 'Tshrinivasan · resized',
    license: 'https://creativecommons.org/licenses/by-sa/3.0/', licenseLabel: 'CC BY-SA 3.0', logo: folder + 'wendy-logo.svg' },
  'tacobell-happier-hour': { url: folder + 'taco-food.webp', alt: 'Frozen slush drink, representative photo',
    source: commons('Lemon-Lime_Slush.jpg'), credit: 'Lemsipmatt · resized',
    license: 'https://creativecommons.org/licenses/by-sa/2.0/', licenseLabel: 'CC BY-SA 2.0', logo: folder + 'taco-logo.svg' },
  'dunkin-six-meal': { url: folder + 'dunkin-food.webp', alt: 'Egg breakfast sandwich, representative photo',
    source: commons('Egg_breakfast_sandwich.jpg'), credit: 'Renee Comet · resized', licenseLabel: 'Public domain', logo: folder + 'dunkin-logo.svg' },
  'dominos-mix-match': { url: folder + 'domino-food.webp', alt: 'Pepperoni pizza, representative photo',
    source: commons('Pepperoni_Pizza.jpg'), credit: 'Jon Sullivan · resized', licenseLabel: 'Public domain', logo: folder + 'domino-logo.svg' },
};
export function nationalCouponArt(id: string): CouponArt | undefined {
  return Object.hasOwn(couponArt, id) ? couponArt[id] : undefined;
}
export function reviewedDealPhoto(deal: { id: string; image?: string; offer?: string }): Photo | null {
  if (deal.image && /^https:\/\//.test(deal.image)) return { url: deal.image, alt: deal.offer || '' };
  return nationalCouponArt(deal.id) ?? null;
}
