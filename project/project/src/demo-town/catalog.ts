export const catalogSections = {
  restaurants: 'Restaurants',
  stores: 'Retail stores',
  products: 'Products',
  vehicles: 'Vehicles',
  homes: 'Real estate',
  services: 'Services',
  deals: 'Deals & specials',
  events: 'Events',
} as const;

export type Section = keyof typeof catalogSections;
export type Kind = 'restaurant' | 'store' | 'dealer' | 'brokerage' | 'product' | 'digital' | 'menu' |
  'vehicle' | 'property' | 'service' | 'deal' | 'special' | 'event' | 'update';
export type Listing = {
  id: string;
  kind: Kind;
  title: string;
  business: string;
  description: string;
  descriptionLine: string;
  price: number;
  stock: number;
  visible: boolean;
  art: Section;
  photos?: string[];
};
export const kindLabels: Record<Kind, string> = {
  restaurant: 'Restaurant', store: 'Retail store', dealer: 'Dealership', brokerage: 'Brokerage',
  product: 'Product', digital: 'Digital product', menu: 'Menu item', vehicle: 'Vehicle', property: 'Property',
  service: 'Service', deal: 'Daily deal', special: 'Restaurant special', event: 'Community event', update: 'Business update',
};

type SeedOptions = Partial<Pick<Listing, 'price' | 'stock' | 'description' | 'business'>>;
export function listing(
  id: string, kind: Kind, art: Section, title: string, descriptionLine: string, seed: SeedOptions = {},
): Listing {
  return {
    id, kind, art, title, descriptionLine,
    business: seed.business || title,
    description: seed.description || 'Explore this sample listing in Maple Junction. Availability and activity are for practice.',
    price: seed.price || 0,
    stock: seed.stock ?? 12,
    visible: true,
  };
}

const restaurants = [
  'The Juniper Table', 'Maple Street Café', 'Orchard Ice Cream', 'Fox Hollow Pizza', 'Railway Diner',
  'Sunday Biscuit Kitchen', 'Clover & Crumb', 'Cornerstone Smokehouse', 'The Blue Skillet', 'Market Day Tacos',
  'North Mill Noodles', 'The Honey Jar Bakery', 'Little Spruce Coffee', 'Depot Sandwich Co.', 'Porchlight Supper Club',
  'The Flour Shed', 'Riverbend Dairy Bar', 'Elm Street Bagels', 'Fieldstone Grill', 'The Harvest Bowl',
];
const stores = [
  'Mill & Maple Goods', 'The Paper Finch', 'Junction General Store', 'Wild Fern Florals', 'Blue Door Books',
  'Cedar Lane Vintage', 'Maple Maker Co.', 'Town Line Outfitters', 'Pine & Parcel', 'The Woven Basket',
  'Meadow House Mercantile', 'Front Porch Records', 'Spruce Street Pet Supply', 'The Weekend Workshop', 'Red Brick Antiques',
  'Oak & Iron Hardware', 'Township Toy Shop', 'Market Glass Studio', 'Lake Road Sporting Goods', 'Pocketful of Thread',
];
const dishes = ['Maple onion smashburger', 'Roasted tomato sandwich', 'Salted caramel sundae', 'Wood-fired garden pizza', 'Blueberry pancake stack', 'Buttermilk biscuit sandwich'];
const goods = ['Amber candle', 'Letterpress notebook', 'Canvas market tote', 'Dried flower posy', 'Local history paperback', 'Vintage stoneware mug'];
const dealers = ['Maple Junction Motors', 'Northline Auto', 'County Road Trucks', 'Depot EV Center'];
const brokers = ['Maple Junction Realty', 'Hearthstone Homes', 'County Line Land & Realty', 'Meadow Key Properties'];
const cars = [
  '2024 Honda CR-V EX', '2023 Toyota RAV4 XLE', '2022 Subaru Forester Premium', '2024 Ford Maverick XLT',
  '2023 Hyundai Tucson SEL', '2022 Chevrolet Silverado LT', '2024 Mazda CX-50 Select', '2021 Honda Civic Sport',
  '2023 Kia Sportage EX', '2022 Ford F-150 XLT', '2024 Nissan Rogue SV', '2023 Volkswagen Tiguan SE',
  '2022 Toyota Camry SE', '2024 Subaru Outback Premium', '2023 Honda Accord EX', '2024 Hyundai Ioniq 5 SE',
  '2023 Chevrolet Bolt EUV LT', '2022 Jeep Grand Cherokee Laredo', '2024 Ford Escape Active', '2023 Toyota Tacoma SR5',
];
const streets = ['Maple', 'Orchard', 'Depot', 'Juniper', 'Cedar', 'Elm', 'Spruce', 'Meadow', 'Willow', 'Hearthstone'];
const serviceSpecs = [
  ['Weekly mowing', 'Fresh Cut Lawn Co.', 'Mow, trim and clear pavement', 45],
  ['Tree trimming', 'High Branch Tree Care', 'Canopy trimming and branch cleanup', 155],
  ['Driveway snow removal', 'Northside Snow & Mow', 'Single driveway and sidewalk', 48],
  ['Leaf cleanup', 'Fresh Cut Lawn Co.', 'Rake, bag and haul leaves', 85],
  ['Gutter cleaning', 'Hearth & Home Handyman', 'Clear gutters and downspouts', 115],
  ['Garden bed refresh', 'Clover Garden Service', 'Weeding and fresh mulch', 125],
  ['Pressure washing', 'Hearth & Home Handyman', 'Patio or front walk wash', 89],
  ['Math tutoring', 'Junction Learning Studio', 'One-hour tutoring session', 38],
  ['Event catering consultation', 'The Juniper Table', 'Plan a menu for your gathering', 25],
  ['Porch railing repair', 'Hearth & Home Handyman', 'In-person repair assessment', 49],
] as const;

export const initialCatalog: Listing[] = [
  ...restaurants.flatMap((name, i) => [
    listing('restaurant-' + i, 'restaurant', 'restaurants', name, ['American café', 'Coffee & breakfast', 'Ice cream shop', 'Pizza restaurant'][i % 4], {
      description: 'Stop by for local favorites, a rotating menu and seasonal specials. Browse the menu and try a sample restaurant order.',
    }),
    listing('menu-' + i, 'menu', 'restaurants', i < dishes.length ? dishes[i] : ['House lunch plate', 'Seasonal bakery box', 'Weekend brunch special'][i % 3], 'Menu · pickup', {
      business: name, price: 8.5 + (i % 8) * 1.25, stock: 25,
    }),
  ]),
  ...stores.flatMap((name, i) => [
    listing('store-' + i, 'store', 'stores', name, ['Home goods', 'Gifts & stationery', 'General goods', 'Handmade & vintage'][i % 4], {
      description: 'Explore a fictional independent shop. Buy a sample item, follow the business, or open its store dashboard.',
    }),
    listing('product-' + i, 'product', 'products', i < goods.length ? goods[i] : ['Handmade gift set', 'Small-batch studio goods', 'Weekend market find'][i % 3], 'Ships from Maple Junction', {
      business: name, price: 14 + (i % 10) * 3, stock: 12,
    }),
  ]),
  ...dealers.map((name, i) => listing('dealer-' + i, 'dealer', 'vehicles', name, 'Sample dealership · 5 vehicles')),
  ...brokers.map((name, i) => listing('brokerage-' + i, 'brokerage', 'homes', name, 'Sample real estate office · 5 listings')),
  ...cars.map((name, i) => listing('vehicle-' + i, 'vehicle', 'vehicles', name, (18_440 + i * 2_170).toLocaleString('en-US') + ' mi · ' + (i % 3 === 0 ? 'AWD' : 'Automatic'), {
    business: dealers[i % dealers.length], price: 17_450 + i * 917, stock: 1,
    description: 'Sample vehicle with a fictional asking price and mileage. Use the test drive form to send a request to its sample dealership dashboard.',
  })),
  ...Array.from({ length: 20 }, (_, i) => listing('property-' + i, 'property', 'homes', (104 + i * 23) + ' ' + streets[i % streets.length] + ' ' + (i < 10 ? 'Lane' : 'Drive'), (2 + i % 4) + ' beds · ' + (1 + i % 3) + ' baths · ' + (1320 + i * 96).toLocaleString('en-US') + ' sq ft', {
    business: brokers[i % brokers.length], price: 199_500 + i * 14_900, stock: 1,
    description: 'Fictional residential listing in Maple Junction. Try requesting a tour and reviewing it in the agent dashboard.',
  })),
  listing('land-0', 'property', 'homes', 'County Road 14 acreage', 'Land · 18.6 acres · 12 tillable', { business: brokers[2], price: 169_500 }),
  listing('commercial-0', 'property', 'homes', 'Old Mill storefront', 'Commercial · 2,450 sq ft', { business: brokers[1], price: 225_000 }),
  ...serviceSpecs.map(([title, business, label, price], i) => listing('service-' + i, 'service', 'services', title, label, {
    business, price, description: 'Pick a date and send a sample booking to the provider dashboard. Mowing and snow requests also support a customer-set offer.',
  })),
  listing('deal-0', 'deal', 'deals', 'Two lunches for $18', 'Today’s Deal · pickup', { business: restaurants[0], price: 18, stock: 15, description: 'Pick up two lunch plates. Test checkout issues a sample redemption code for the restaurant dashboard.' }),
  listing('deal-1', 'deal', 'deals', 'Market candle bundle', 'Today’s Deal · pickup', { business: stores[0], price: 22, stock: 9 }),
  listing('special-0', 'special', 'deals', 'Pie and coffee special', 'Restaurant special · 2–4 PM', { business: restaurants[1], price: 8.5, stock: 22 }),
  listing('special-1', 'special', 'deals', 'Two-scoop sundae', 'Restaurant special · pickup', { business: restaurants[2], price: 6, stock: 14 }),
  listing('event-0', 'event', 'events', 'Saturday Market on Main', 'Saturday · 9 AM · Depot Square', { business: 'Maple Street Café', stock: 75, description: 'Browse the fictional market and reserve a space in the demo. This event is an example of a business-created community event.' }),
  listing('event-1', 'event', 'events', 'Music at the Mill', 'Friday · 6 PM · Mill Courtyard', { business: 'Mill & Maple Goods', price: 12, stock: 40 }),
  listing('event-2', 'event', 'events', 'Classic Car Morning', 'Sunday · 10 AM · Motor Row', { business: dealers[0], stock: 80 }),
  listing('digital-0', 'digital', 'products', 'Weekend in Maple Junction guide', 'Digital download · town guide', { business: stores[1], price: 5, stock: 100 }),
];

export const featuredIds = ['restaurant-0', 'store-0', 'dealer-0', 'brokerage-0'];
const businessKinds: Kind[] = ['restaurant', 'store', 'dealer', 'brokerage'];
export const isBusiness = (item: Listing) => businessKinds.includes(item.kind);
export const canBuy = (item: Listing) => ['product', 'digital', 'menu', 'deal', 'special'].includes(item.kind) || (item.kind === 'event' && item.price > 0);
export const money = (amount: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
