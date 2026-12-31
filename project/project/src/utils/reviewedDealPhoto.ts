type Photo = { identity?: true; url: string; alt: string; source?: string; credit?: string; license?: string; licenseLabel?: string };
type CouponArt = Photo & { logo: string; source: string; credit: string };
const folder = '/daytona-market/national-coupon/';
const commons = (file: string) => 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(file);
const couponArt: Record<string, CouponArt> = {
  'mcd-medium-fries': { url: '/daytona-market/mcd-medium-fries-reviewed.webp', alt: 'McDonald’s medium fries, representative photo',
    source: commons("McDonald's_Medium_Size_French_Fries.jpg"), credit: '_BuBBy_ · resized',
    license: 'https://creativecommons.org/licenses/by/2.0/', licenseLabel: 'CC BY 2.0', logo: folder + 'mcd-logo.svg' },
  'mcd-breakfast-sandwich': { url:'/deal-art/real-chain/mcd-breakfast.webp', alt:'McDonald’s Egg McMuffin, real brand product photograph (2011; eligible sandwiches may vary)', source:commons('McD-Egg-McMuffin.jpg'), credit:'Evan-Amos · public domain · resized', licenseLabel:'Public domain',logo:folder+'mcd-logo.svg' },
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
  'key-west-fury-birthday-free': {url:'/deal-art/verified-local/key-west-sailing.webp',
    alt:"Sailing ship off Key West, Florida; representative destination photo, not a Fury boat", source:commons("Gfp-florida-keys-key-west-sailing-ship.jpg"),
    credit:"Yinan Chen · representative destination (2013) · resized", licenseLabel:"Public domain"},
  'albuquerque-balloon-museum-free-admission': {identity:true,url:'/deal-art/verified-local/balloon-museum.webp',
    alt:"Anderson-Abruzzo Albuquerque International Balloon Museum, archival exterior (2008)", source:commons("Albuquerque balloon museum.jpg"),
    credit:"PerryPlanet · archival venue (2008) · resized", licenseLabel:"Public domain"},
  'chicago-field-museum-museums-for-all': {identity:true,url:'/deal-art/verified-local/field-museum.webp',
    alt:"SUE at the Field Museum, archival exhibit photo (2013; not the current layout)", source:commons("Sue side full (Field museum).png"),
    credit:"Dallas Krentzel · archival exhibit (2013) · resized", license:"https://creativecommons.org/licenses/by/2.0/", licenseLabel:"CC BY 2.0"},
  'myrtle-beach-skywheel-vip-savings': {identity:true,url:'/deal-art/verified-local/myrtle-skywheel.webp',
    alt:"SkyWheel Myrtle Beach at night, archival venue photo (2011)", source:commons("Skywheel.JPG"),
    credit:"Mtvjock · archival venue (2011) · resized", license:"https://creativecommons.org/publicdomain/zero/1.0/", licenseLabel:"CC0"},
  'daytona-rolex-24-2027-govx': {identity:true,url:'/deal-art/verified-local/daytona-grandstands.webp',
    alt:"Daytona International Speedway grandstands, 2024 archival photo (not the 2027 race)", source:commons("Daytona-International-Speedway-June-30-2024.jpg"),
    credit:"GT3Simon · archival venue (2024) · resized", license:"https://creativecommons.org/licenses/by/4.0/", licenseLabel:"CC BY 4.0"},
};
export function nationalCouponArt(id: string): CouponArt | undefined {
  return Object.hasOwn(couponArt, id) ? couponArt[id] : undefined;
}
export const realChainPhoto: Record<string,Photo> = {
 'caseys':{url:'/deal-art/real-chain/caseys-pizza.webp',alt:'Real Casey’s taco pizza photographed in 2014; representative pizza, not a current ad',source:commons("Taco_pizza_from_Casey's_General_Store.jpg"),credit:'Junk Food Living · photograph cropped and resized',license:'https://creativecommons.org/licenses/by/2.0/',licenseLabel:'CC BY 2.0'},
 'mcd-fries':couponArt['mcd-medium-fries'],
 'mcd-breakfast':couponArt['mcd-breakfast-sandwich'],
 'publix':{url:'/deal-art/real-chain/publix-orlando.webp',alt:'Photo of a real Publix store in Orlando, not the selected branch', source:commons('Inside_of_a_Publix_store_in_Orlando,_Florida.jpg'),credit:'Nielsoncaetanosalmeron · photographed Orlando store (2025) · resized',license:'https://creativecommons.org/licenses/by/4.0/',licenseLabel:'CC BY 4.0'},
 'subway':{url:'/deal-art/real-chain/subway-footlong.webp',alt:'Real Subway Signature Footlong sandwiches from Subway’s 2023 handout; representative selection, not exact quantity or current promotion',source:commons('Subway_Footlong_Signature_Sandwiches.jpg'),credit:'Provided by Subway · 2023 · resized',license:'https://creativecommons.org/licenses/by-sa/4.0/',licenseLabel:'CC BY-SA 4.0'},
 'panda':{url:'/deal-art/real-chain/panda-meal.webp',alt:'Actual Panda Express meal photograph (2016; representative)', source:commons('Typical_Panda_Meal.jpg'),credit:'Seyon · actual brand food · resized',license:'https://creativecommons.org/licenses/by-sa/4.0/',licenseLabel:'CC BY-SA 4.0'},
 'burger-king':{url:'/deal-art/real-chain/burger-king-meal.webp',alt:'Actual Burger King meal photographed in 2008, representative brand meal only, not a current offer meal',source:commons('BurgerKingFood.jpg'),credit:'John Stephen Dwyer · archival brand meal · resized',licenseLabel:'Public domain'},
 'popeyes':{url:'/deal-art/real-chain/popeyes-sandwich.webp',alt:'Actual Popeyes chicken sandwich photo (2019; representative eligible item)',source:commons('Popeyes_chicken_sandwich.jpg'),credit:'Daiisyy · actual brand food · resized',license:'https://creativecommons.org/licenses/by-sa/4.0/',licenseLabel:'CC BY-SA 4.0'},
 'texas-roadhouse':{identity:true,url:'/deal-art/real-chain/texas-roadhouse-exterior.webp',alt:'Texas Roadhouse restaurant exterior in Tallahassee, Florida (2025; not your selected branch)',source:commons('Texas_Roadhouse,_Tallahassee,_Florida.jpg'),credit:'The Bushranger · representative branch · resized',license:'https://creativecommons.org/licenses/by-sa/4.0/',licenseLabel:'CC BY-SA 4.0'},
 'texas-early-dine':{url:'/deal-art/real-chain/early-dine-steak.webp',alt:'Grilled steak with baked potato and gravy; representative steak dinner, not an actual Texas Roadhouse menu photo',source:commons('Grilled_steak_with_baked_potato_and_gravy.jpg'),credit:'hiwarz · representative steak dinner · resized',license:'https://creativecommons.org/licenses/by/2.0/',licenseLabel:'CC BY 2.0'},
 'popeyes-tenders':{url:'/deal-art/real-chain/popeyes-tenders.webp',alt:'Actual Popeyes chicken tenders (2014; representative, not the current promotion or exact quantity)',source:commons("Popeye's_Louisiana_Kitchen_Chicken_Tenders_(16142076466).jpg"),credit:'Willis Lam · representative brand tenders · resized',license:'https://creativecommons.org/licenses/by-sa/2.0/',licenseLabel:'CC BY-SA 2.0'},
 'popeyes-wings':{url:'/deal-art/real-chain/fried-wings.webp',alt:'Representative fried chicken wings, not Popeyes’ actual dish or exact quantity',source:commons('Fried_Chicken_Wings_(54282490120).jpg'),credit:'chooyutshing · representative wings · resized',license:'https://creativecommons.org/licenses/by/2.0/',licenseLabel:'CC BY 2.0'},
 'burger-king-whopper':{url:'/deal-art/real-chain/burger-king-whopper.webp',alt:'Actual Burger King Whopper photographed in Austria, representative product; local recipe may vary',source:commons('Whopper.jpg'),credit:'Tokfo · representative Whopper · resized',license:cco,licenseLabel:'CC0'},
 'subway-meal':{url:'/deal-art/real-chain/subway-meal.webp',alt:'Actual Subway sandwich, chips and drink photographed in Finland; representative meal, size and ingredients may vary',source:commons('Subway_Chicken_Teriyaki_full_meal.jpg'),credit:'JIP · representative brand meal · resized',license:'https://creativecommons.org/licenses/by-sa/4.0/',licenseLabel:'CC BY-SA 4.0'},
 'subway-single':{url:'/deal-art/real-chain/subway-single-footlong.webp',alt:'Actual Subway Footlong from 2023; representative brand sandwich, offer eligibility varies',source:commons('Subway_The_Beast_Footlong_Sub.jpg'),credit:'Gerardo Moya for Getty Images / Subway · representative · resized',license:'https://creativecommons.org/licenses/by-sa/4.0/',licenseLabel:'CC BY-SA 4.0'},
 'fuel':{url:'/deal-art/real-chain/gas-pump.webp',alt:'Actual photo of a driver refueling a vehicle; representative, not a specific station',source:commons('Gas_Pump_(54558514650).jpg'),credit:'Tony Webster · representative photo · resized',license:'https://creativecommons.org/licenses/by/2.0/',licenseLabel:'CC BY 2.0'},
};
export function reviewedDealPhoto(deal: { id: string; image?: string; offer?: string }): Photo | null {
  if (deal.image && /^https:\/\//.test(deal.image)) return { url: deal.image, alt: deal.offer || '' };
  if(/(?:^|-)publix-/.test(deal.id))return realChainPhoto.publix;
  return nationalCouponArt(deal.id) ?? (Object.hasOwn(localArt, deal.id) ? localArt[deal.id] : null);
}
