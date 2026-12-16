// Ordinary city-specific links. These are not affiliate or booking API links.
const direct = new Map([
  ['orlando, fl', 'https://www.hotels.com/de1404711/hotels-orlando-florida/'],
  ['daytona beach, fl', 'https://www.hotels.com/de1642958/hotels-daytona-beach-and-vicinity-florida/'],
  ['ottumwa, ia', 'https://www.hotels.com/de1644946/hotels-ottumwa-and-vicinity-iowa/'],
  ['pigeon forge, tn', 'https://www.hotels.com/de1442700/hotels-pigeon-forge-tennessee/'],
  ['gatlinburg, tn', 'https://www.hotels.com/de1427008/hotels-gatlinburg-tennessee/'],
  ['sevierville, tn', 'https://www.hotels.com/de1421197/hotels-sevierville-tennessee/'],
  ['knoxville, tn', 'https://www.hotels.com/de1644984/hotels-knoxville-and-vicinity-tennessee/'],
]);

/** @param {string} city @param {string} state */
export function hotelSearchUrl(city, state) {
  const destination = [city.trim(), state.toUpperCase().trim()].filter(Boolean).join(', ');
  return direct.get(destination.toLowerCase()) ||
    (destination ? 'https://www.hotels.com/Hotel-Search?destination=' + encodeURIComponent(destination) : 'https://www.hotels.com/');
}
