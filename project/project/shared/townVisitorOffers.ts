const by = 'https://creativecommons.org/licenses/';
const commons = 'https://commons.wikimedia.org/wiki/File:';
export const visitorMarkets = {
  'pigeon forge': {
    photo: 'wonderworks', alt: 'WonderWorks in Pigeon Forge', credit: 'Artaxerxes',
    source: commons + 'WonderWorks_100_Music_Road_downtown_Pigeon_Forge_TN_December_2023_04.jpg', license: by + 'by-sa/4.0/',
    offer: 'WonderWorks: $2 off tickets online', terms: 'Fill out the merchant’s form for a discount code, then buy tickets directly online.',
    redeem: 'https://www.wonderworksonline.com/pigeon-forge/discounts/',
    stay: 'https://www.mypigeonforge.com/lodging/hotels/',
    hotel: 'Arbors at Island Landing', hotelUrl: 'https://arborshotel.com/front-page/',
  },
  'gatlinburg': {
    photo: 'gatlinburg', alt: 'Gatlinburg Space Needle', credit: 'Sarah Stierch',
    source: commons + 'Gatlinburg_Space_Needle_and_moon_-_October_2023_-_Sarah_Stierch.jpg', license: by + 'by/4.0/',
    offer: 'Gatlinburg River Inn: 15% off advance bookings', terms: 'Book 14 days ahead directly with the hotel; availability varies.',
    redeem: 'https://www.gatlinburgriverinn.com/',
    stay: 'https://www.gatlinburg.com/places-to-stay/hotels-and-motels/',
    hotel: 'Gatlinburg River Inn', hotelUrl: 'https://www.gatlinburgriverinn.com/',
  },
  'sevierville': {
    photo: 'sevierville', alt: 'Sevier County Courthouse in downtown Sevierville', credit: 'Roc0ast3r',
    source: commons + 'Sevier_County_Courthouse_with_flag_of_the_United_States_-_2.jpg', license: 'https://creativecommons.org/publicdomain/zero/1.0/',
    offer: 'SkyLand Ranch: $59.99 three-attraction pass', terms: 'Includes rides at three locations and one repeat activity. This is a ticket package, not a coupon code.',
    redeem: 'https://www.skylandranch.com/save/',
    stay: 'https://visitsevierville.com/Lodging-Hotels.aspx',
    hotel: 'Historic Central Hotel', hotelUrl: 'https://thehistoriccentralhotel.com/',
  },
  'knoxville': {
    photo: 'sunsphere', alt: 'The Sunsphere in Knoxville', credit: 'J.Glover',
    source: commons + 'Sunsphere.jpg', license: by + 'by-sa/2.5/',
    offer: 'Sunsphere: $1 off for veterans and first responders', terms: 'Discount applies to eligible adult tickets purchased in person.',
    redeem: 'https://shop.visitknoxville.com/products/sunsphere-tickets',
    stay: 'https://www.visitknoxville.com/places-to-stay/hotels/',
    hotel: 'Hilton Knoxville', hotelUrl: 'https://www.hilton.com/en/hotels/knxkhhf-hilton-knoxville/',
  },
} as const;

export const visitorOffersReviewBy = Date.parse('2027-01-16T05:00:00Z');

export function visitorMarket(location: { city: string; state: string }) {
  const key = location.city.trim().toLowerCase();
  if (location.state.toUpperCase() !== 'TN' || !Object.prototype.hasOwnProperty.call(visitorMarkets, key)) return undefined;
  return visitorMarkets[key as keyof typeof visitorMarkets];
}
