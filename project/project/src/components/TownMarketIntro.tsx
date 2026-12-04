import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LOCAL_DIRECTORY_PAGE } from '../../shared/directoryPilot';
import { ArrowRight, CalendarDays, CarFront, Coffee, Home, Leaf, MapPin, Package, Store, Tag, Wrench, Compass } from 'lucide-react';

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
const businessTownCategories = {
  products: { ...townCategories.products, label: 'Shop Local' },
  services: { ...townCategories.services, label: 'Local Services' },
  automotive: { label: 'Automotive', icon: Wrench },
  vehicles: townCategories.vehicles,
  homes: townCategories.homes,
  recreation: { label: 'Things to Do', icon: Compass },
  events: townCategories.events,
  deals: { ...townCategories.deals, label: 'Direct Deals' },
  restaurants: townCategories.restaurants,
  specials: { label: 'Restaurant Specials', icon: Coffee },
  stores: { ...townCategories.stores, label: 'Business Directory' },
};
export type TownCategory = keyof typeof businessTownCategories;

const defaultPhoto = '/demo-town-media/main-street.webp';

type HeroBusiness = { name: string; path: string; image: string; category: string };

function HeroPhoto({ url, alt }: { url: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  return <img className="tm-hero-photo" src={failed ? defaultPhoto : url} alt={failed ? '' : alt}
    fetchPriority="high" width="1400" height="933" onError={() => setFailed(true)} />;
}

export function TownMarketIntro({ place, deals, directory, photo, featuredBusiness }: {
  place: string; deals: string; directory: string; photo?: { url: string; alt: string }; featuredBusiness?: HeroBusiness;
}) {
  const photoUrl = photo?.url || defaultPhoto;
  return <section className="tm-hero" aria-labelledby="town-market-title">
    <div className="tm-hero-copy">
      <p className="tm-location"><MapPin size={17} aria-hidden="true" /> {place}</p>
      <h2 id="town-market-title">Shop local,<br />sell everywhere.</h2>
      <p>Find local businesses, shop today’s deals, and see what’s happening around town.</p>
      <div className="flex flex-wrap gap-2">
        <Link className="bz-button bz-button-gold" to={deals}>Explore today’s deals <ArrowRight size={17} aria-hidden="true" /></Link>
        <Link className="bz-button bz-button-outline" to={directory} reloadDocument={directory.startsWith(LOCAL_DIRECTORY_PAGE)}>
          Browse businesses
        </Link>
      </div>
    </div>
    {featuredBusiness
      ? <Link to={featuredBusiness.path} className="tm-hero-business">
          {featuredBusiness.image && <img src={featuredBusiness.image} alt="" fetchPriority="high"
            onError={event => { event.currentTarget.style.display = 'none'; }} />}
          <div className="tm-hero-business-copy">
            <span className="text-sm font-semibold">Featured business</span>
            <h3>{featuredBusiness.name}</h3>
            <span className="text-sm">{featuredBusiness.category}</span>
            <span className="inline-flex items-center gap-2 font-semibold underline">
              Visit business <ArrowRight size={17} aria-hidden="true" />
            </span>
          </div>
        </Link>
      : <HeroPhoto key={photoUrl} url={photoUrl} alt={photo?.alt || ''} />}
  </section>;
}

export function TownCategoryNav({ pathFor, live = false }: {
  pathFor: (category: keyof typeof townCategories) => string;
  live?: false;
} | {
  pathFor: (category: TownCategory) => string;
  live: true;
}) {
  const categories = live ? businessTownCategories : townCategories;
  return <nav className={live ? "tm-categories tm-live-categories" : "tm-categories"} id="town-categories" aria-label="Browse town">
    {Object.entries(categories).map(([category, { label, icon: Icon }]) => {
      const path = live ? pathFor(category as TownCategory) : pathFor(category as keyof typeof townCategories);
      return <Link key={category} to={path} reloadDocument={path.startsWith(LOCAL_DIRECTORY_PAGE)}><Icon size={21} aria-hidden="true" />{label}</Link>;
    })}
  </nav>;
}
