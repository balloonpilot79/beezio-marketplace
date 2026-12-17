export const MAX_LISTING_PHOTOS = 12;

export const categories = {
  property: {
    homes: 'Residential homes', farmland: 'Farmland', recreation: 'Hunting and recreational land',
    lots: 'Vacant land and building lots', acreages: 'Acreages', commercial: 'Commercial properties',
    industrial: 'Industrial properties', rentals: 'Rental properties', multifamily: 'Multi-family properties',
    auction: 'Real estate auctions',
  },
  vehicle: {
    cars: 'Cars', trucks: 'Trucks', suvs: 'SUVs', vans: 'Vans', motorcycles: 'Motorcycles',
    rv: 'RVs and campers', commercial_vehicle: 'Commercial vehicles',
  },
};
export type ListingKind = keyof typeof categories;
export const LISTING_PHOTO_LIMITS: Record<ListingKind, number> = { property: 24, vehicle: 8 };
export const directoryCategories = [
  'Lawn mowing and landscaping', 'Snow and sidewalk clearing', 'Tree trimming and removal',
  'Cleaning services', 'Handyman and home repair', 'Local services',
  'Automotive repair', 'Oil changes', 'Tire shops', 'Auto body shops', 'Auto detailing', 'Towing services',
  'Dealership and automotive services', 'Attractions', 'Adventure recreation', 'Ziplining', 'Parasailing',
  'Go-karts', 'Mini golf', 'Golf courses', 'Bowling and arcades', 'Parks and trails', 'Museums and attractions', 'Swimming and waterparks',
  'Real estate agents', 'Real estate brokerages', 'Land specialists', 'Real estate auction companies',
  'Car dealerships', 'Truck dealerships', 'Motorcycle dealerships', 'RV dealerships',
];
export const reachOptions = {
  local: 'Local community', '10': '10 miles', '25': '25 miles', '50': '50 miles', '100': '100 miles',
  '250': '250 miles', custom: 'Custom mileage radius', cities: 'Selected cities', counties: 'Selected counties',
  state: 'Statewide', nationwide: 'Nationwide',
};
export type ListingReach = keyof typeof reachOptions;
export const generalHousingReach = ['local', 'state', 'nationwide'];
export const isRadius = (reach: string) => /^\d+$/.test(reach) || reach === 'custom';
export const fieldLabels: Record<string, string> = {
  bedrooms: 'Bedrooms', bathrooms: 'Bathrooms', sqft: 'Building square footage', lot_size: 'Lot size',
  acreage: 'Total acreage', tillable: 'Tillable acreage', per_acre: 'Price per acre', land_use: 'Land use',
  improvements: 'Improvements', property_type: 'Property type', zoning: 'Zoning', price_type: 'Sale or lease',
  year: 'Year', make: 'Make', model: 'Model', trim: 'Trim', mileage: 'Mileage', condition: 'Condition',
  transmission: 'Transmission', fuel: 'Fuel type', vin: 'VIN',
};
export const numericFields = ['bedrooms', 'bathrooms', 'sqft', 'acreage', 'tillable', 'per_acre', 'year', 'mileage'];
export function listingFields(kind: ListingKind, category: string) {
  if (kind === 'vehicle') return ['year', 'make', 'model', 'trim', 'mileage', 'condition', 'transmission', 'fuel', 'vin'];
  if (['homes', 'rentals', 'multifamily'].includes(category)) return ['bedrooms', 'bathrooms', 'sqft', 'lot_size', ...(category === 'rentals' ? ['price_type'] : [])];
  if (['commercial', 'industrial'].includes(category)) return ['sqft', 'acreage', 'property_type', 'zoning', 'price_type'];
  if (category === 'auction') return ['property_type', 'acreage', 'sqft', 'land_use', 'improvements'];
  return ['acreage', 'tillable', 'per_acre', 'land_use', 'improvements'];
}
export type Listing = {
  id: string; owner_id: string; kind: ListingKind; category: string; title: string; description: string;
  price_cents: number; city: string; state: string; zip: string; county: string; address: string;
  latitude: number | null; longitude: number | null; details: Record<string, string>;
  private_owner?: boolean;
  photos: string[]; business_name: string; agent_name: string; contact_email: string; contact_phone: string;
  external_url: string; test_drive_url: string; availability: 'available' | 'pending' | 'sold' | 'unavailable';
  moderation: 'review' | 'approved' | 'rejected'; reach: ListingReach; radius_miles: number | null;
  targets: string[]; expires_at: string | null; featured_until: string | null; featured_paid: boolean; updated_at: string;
};
export const listingRoot = (kind: ListingKind) => kind === 'property' ? '/real-estate' : '/vehicles';
export const listingPath = (kind: ListingKind, id: string) => listingRoot(kind) + '/' + id;
export const categoryLabel = (kind: ListingKind, key: string) => (categories[kind] as Record<string, string>)[key] || key;
export const listingPrice = (cents: number) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: cents % 100 ? 2 : 0,
}).format(cents / 100);
