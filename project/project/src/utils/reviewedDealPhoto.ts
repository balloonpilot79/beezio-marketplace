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
  'sushi-saint-bites': {url:'/deal-art/verified-local/edamame.webp',
    alt:'Edamame, representative food photo, not Sushi Saint’s actual dish', source:commons('Edamame_-_boild_green_soybeans.jpg'),
    credit:'Kanko* · representative food · resized', license:'https://creativecommons.org/licenses/by/2.0/', licenseLabel:'CC BY 2.0'},
  'melting-happy': {url:'/deal-art/verified-local/melting-fondue.webp',
    alt:'Chocolate fondue at another Melting Pot location, representative chain product (2009)', source:commons('DSC09206,_Melting_Pot_Restaurant,_San_Mateo,_CA_(5501220019).jpg'),
    credit:'Jim G · representative chain product (2009) · resized', license:'https://creativecommons.org/licenses/by/2.0/', licenseLabel:'CC BY 2.0'},
  'fort-lauderdale-catch-cut-holiday-2026': {url:'/deal-art/verified-local/fort-steak.webp',
    alt:'Steak dinner, representative food photo, not Catch & Cut’s actual dish', source:commons('Steak_Dinner_(Unsplash).jpg'),
    credit:'Eduardo Roda Lopes · representative food · resized', license:cco, licenseLabel:'CC0'},
  'orlando-gatorland-visit-orlando-2026': {identity:true,url:'/deal-art/verified-local/gatorland.webp',
    alt:'Gatorland’s entrance in Orlando, archival venue photo (2012)', source:commons('Gatorland,_2012-11-23.jpg'),
    credit:'Rusty Clark · archival venue (2012) · resized', license:'https://creativecommons.org/licenses/by/2.0/', licenseLabel:'CC BY 2.0'},
  'orlando-rosen-holiday-2026': {identity:true,url:'/deal-art/verified-local/rosen-shingle.webp',
    alt:'Rosen Shingle Creek Hotel, Orlando, archival exterior photograph (2009; not the holiday display)', source:commons('Rosen_Shingle_Creek_Hotel,_Orlando,_Florida,_Nov._2009.jpg'),
    credit:'Phillip Capper · archival exterior (2009) · resized', license:'https://creativecommons.org/licenses/by/2.0/', licenseLabel:'CC BY 2.0'},
  'orlando-cold-stone-2027': {url:'/deal-art/verified-local/cold-stone.webp',
    alt:'Cold Stone Creamery ice cream, representative brand product photographed at another location', source:commons('Ice_cream_served_at_a_Cold_Stone_Creamery.jpg'),
    credit:'Harrison Keely · representative product · resized', license:'https://creativecommons.org/licenses/by/4.0/', licenseLabel:'CC BY 4.0'},
  'stones-tacos': {url:'/deal-art/verified-local/stones-tacos.webp',
    alt:'Soft tacos, representative food photo, not Stones Throw’s actual dish', source:commons('Tacos_in_a_soft_tortilla_5.jpg'),
    credit:'Kurt Kaiser · representative food · resized', license:cco, licenseLabel:'CC0'},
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
