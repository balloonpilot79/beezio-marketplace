type Photo = { identity?: true; url: string; alt: string; source?: string; credit?: string; license?: string; licenseLabel?: string };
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
const cco = 'https://creativecommons.org/publicdomain/zero/1.0/';
const pier: Photo = {identity:true,url: '/deal-art/verified-local/sunglow-pier.webp', alt: 'Crabby Joe’s at Sunglow Pier, archival venue photo',
  source: 'https://www.flickr.com/photos/31195825@N07/3227641605', credit: 'gamiziuk · archival venue photo (2008) · cropped and resized',
  license: 'https://creativecommons.org/licenses/by/2.0/', licenseLabel: 'CC BY 2.0'};
const localArt: Record<string, Photo> = {
  'pier-dinner': pier,
  'crabby-holiday-voucher': pier,
  'lagoon-arcade-double': {identity:true,url:'/daytona-market/lagoon.webp',
    alt:'Daytona Lagoon water park, archival venue photo (not the arcade)',
    source:commons('DaytonaLagoon-0681.JPG'),credit:'Gamweb · archival venue photo (2008) · resized',
    license:'https://creativecommons.org/licenses/by-sa/3.0/',licenseLabel:'CC BY-SA 3.0'},
  'mcks-burger': {url: '/deal-art/verified-local/mcks-burger.webp', alt: 'Burger and fries, representative food photo',
    source: commons('Hamburger_and_fries.jpg'), credit: 'Petey21 · representative food photo · resized', license: cco, licenseLabel: 'CC0'},
  'caribbean-jacks-apps': {url: '/deal-art/verified-local/caribbean-apps.webp', alt: 'Appetizer platter, representative food photo',
    source: commons('Party_food_dish_1.jpg'), credit: 'Tomwsulcer · representative food photo · resized', license: cco, licenseLabel: 'CC0'},
};
export function nationalCouponArt(id: string): CouponArt | undefined {
  return Object.hasOwn(couponArt, id) ? couponArt[id] : undefined;
}
export function reviewedDealPhoto(deal: { id: string; image?: string; offer?: string }): Photo | null {
  if (deal.image && /^https:\/\//.test(deal.image)) return { url: deal.image, alt: deal.offer || '' };
  return nationalCouponArt(deal.id) ?? (Object.hasOwn(localArt, deal.id) ? localArt[deal.id] : null);
}
