import { useState } from 'react';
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
        <Link className="bz-button bz-button-outline" to={directory}>Browse businesses</Link>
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

export function TownCategoryNav({ pathFor }: { pathFor: (category: TownCategory) => string }) {
  return <nav className="tm-categories" id="town-categories" aria-label="Browse town">
    {(Object.keys(townCategories) as TownCategory[]).map(category => {
      const { label, icon: Icon } = townCategories[category];
      return <Link key={category} to={pathFor(category)}><Icon size={21} aria-hidden="true" />{label}</Link>;
    })}
  </nav>;
}
