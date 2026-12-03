import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, CarFront, Coffee, Home, Leaf, MapPin, Package, Store, Tag } from 'lucide-react';

export const townCategories = {
  restaurants: { label: 'Restaurants', icon: Coffee },
  stores: { label: 'Retail stores', icon: Store },
  products: { label: 'Products', icon: Package },
  vehicles: { label: 'Vehicles', icon: CarFront },
  homes: { label: 'Real estate', icon: Home },
  services: { label: 'Services', icon: Leaf },
  deals: { label: 'Deals & specials', icon: Tag },
  events: { label: 'Events', icon: CalendarDays },
};
export type TownCategory = keyof typeof townCategories;

export function TownMarketIntro({ place, deals, directory }: { place: string; deals: string; directory: string }) {
  return <section className="tm-hero" aria-labelledby="town-market-title">
    <div className="tm-hero-copy">
      <p className="tm-location"><MapPin size={17} aria-hidden="true" /> {place}</p>
      <h2 id="town-market-title">Shop local,<br />sell everywhere.</h2>
      <p>Find local businesses, shop today’s deals, and see what’s happening around town.</p>
      <div className="flex flex-wrap gap-2">
        <Link className="bz-button bz-button-gold" to={deals}>Explore today’s deals <ArrowRight size={17} aria-hidden="true" /></Link>
        <Link className="bz-button bz-button-outline" to={directory}>Browse businesses</Link>
      </div>
    </div>
    <img src="/demo-town-media/main-street.webp" alt="" fetchPriority="high" width="1400" height="933" />
  </section>;
}

export function TownCategoryNav({ pathFor }: { pathFor: (category: TownCategory) => string }) {
  return <nav className="tm-categories" id="town-categories" aria-label="Browse town">
    {(Object.keys(townCategories) as TownCategory[]).map(category => {
      const { label, icon: Icon } = townCategories[category];
      return <Link key={category} to={pathFor(category)}><Icon size={21} aria-hidden="true" />{label}</Link>;
    })}
  </nav>;
}
