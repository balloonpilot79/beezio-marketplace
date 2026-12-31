import { CalendarDays, CarFront, Home, MapPin, ShoppingBag, Store, Tag, Percent, Wrench, ArrowUpRight, Utensils, Key, BedDouble, Compass, Star } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import './townHomeBody.css';

const sections = [
  { label: 'Shop Local', Icon: ShoppingBag, path: '/marketplace?area=local&town_shop=1', tone: 'market', jump: 'main-street-products' },
  { label: 'Local Businesses', Icon: Store, path: '/stores?scope=local', tone: 'shops', jump: 'main-street-shops' },
  { label: 'Daily Deals', Icon: Tag, path: '/deals', tone: 'deals', jump: 'main-street-deals' },
  { label: 'Featured', Icon: Star, path: '/stores?scope=local', tone: 'featured', jump: 'main-street-featured' },
  { label: 'Restaurants', Icon: Utensils, path: '/stores?scope=local&directoryCategory=restaurants', tone: 'shops', jump: 'main-street-dining' },
  { label: 'Local Services', Icon: Wrench, path: '/stores?group=services&scope=local', tone: 'services' },
  { label: 'Events', Icon: CalendarDays, path: '/events', tone: 'events' },
  { label: 'Homes', Icon: Home, path: '/real-estate', tone: 'homes' },
  { label: 'Cars', Icon: CarFront, path: '/vehicles', tone: 'cars' },
  { label: 'Rentals', Icon: Key, path: '/real-estate?category=rentals', tone: 'homes' },
  { label: 'Lodging', Icon: BedDouble, path: '/stores?directoryCategory=things-to-do&q=hotel&scope=local', tone: 'shops' },
  { label: 'Things to Do', Icon: Compass, path: '/things-to-do', tone: 'events' },
  { label: 'Discounts', Icon: Percent, path: '/deals#national-coupons', tone: 'deals' },
];
const mainStreetOrder = ['Daily Deals', 'Featured', 'Shop Local', 'Local Businesses', 'Restaurants', 'Things to Do', 'Events', 'Local Services'];
const mainStreetLabels: Record<string, string> = { 'Local Businesses': 'Local Stores', 'Featured': 'Featured Businesses', 'Things to Do': 'Local Guide' };

function carryTracking(path: string, search: string) {
  const url = new URL(path, 'https://beezio.co');
  const from = new URLSearchParams(search);
  for (const key of ['ref', 'ambassador', 'recruit', 'influencer', 'ic']) {
    const value = from.get(key);
    if (value && /^[A-Za-z0-9_-]{1,64}$/.test(value)) url.searchParams.set(key, value);
  }
  return url.pathname + url.search + url.hash;
}

export default function TownHomeShelf({ area, directoryPath, chooser = '/home?changeLocation=1', independentDealsPath, mainStreetNav = false }: {
  area?: DirectoryLocation | null; directoryPath?: string; chooser?: string; independentDealsPath?: string; mainStreetNav?: boolean;
}) {
  const { search } = useLocation();
  const local = (path: string) => carryTracking(area ? withDirectoryLocation(path, area) : path, search);
  return <section className="town-home-shelf" aria-label={area ? `Explore ${area.city}` : 'Explore your town'}>
    <div className="town-home-shelf-title">
      <div><p>{area ? 'YOUR LOCAL GUIDE' : 'START IN YOUR TOWN'}</p><h2>{area ? `Explore ${area.city}` : 'Explore your town'}</h2></div>
      <a href={area && directoryPath ? carryTracking(directoryPath, search) : local(chooser)}>{area && directoryPath ? 'Browse local businesses' : 'Choose city or ZIP'} <ArrowUpRight size={14} aria-hidden="true" /></a>
    </div>
    <p className="town-home-shelf-swipe">Swipe for more categories →</p>
    <nav className="town-home-shelf-grid" aria-label="Town categories">
      {(mainStreetNav ? mainStreetOrder.map(label => sections.find(section => section.label === label)!) : sections).filter(section => !independentDealsPath || section.label !== 'Discounts').map(({ label, Icon, path, tone, jump }) => <a key={label} href={area && directoryPath && label === 'Local Businesses' ? carryTracking(directoryPath, search) : local(independentDealsPath && label === 'Daily Deals' ? independentDealsPath : path)} data-tone={tone} data-section={mainStreetNav ? jump : undefined} aria-current={mainStreetNav && label === 'Daily Deals' ? 'true' : undefined}>
        <span className="town-category-icon" aria-hidden="true"><Icon size={25} strokeWidth={2.1} /></span><strong>{mainStreetNav ? mainStreetLabels[label] || label : label}</strong>
      </a>)}
    </nav>
    {!area && <p className="town-home-shelf-hint"><MapPin size={15} aria-hidden="true" /> Choose a town to see nearby businesses, deals and events first.</p>}
  </section>;
}
