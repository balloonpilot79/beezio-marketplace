import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, MapPin } from 'lucide-react';
import type { PublicActivity } from '../../shared/publicBusinessActivity';
import BusinessActivityCards from '../components/BusinessActivityCards';
import { ClassifiedRail } from '../components/ClassifiedListingCards';
import FeaturedBusinessCards from '../components/FeaturedBusinessCards';
import HomeProductCard from '../components/HomeProductCard';
import { TownCategoryNav, TownMarketIntro } from '../components/TownMarketIntro';
import HomeShoppingHeader from '../components/HomeShoppingHeader';
import { initialCatalog, isBusiness, kindLabels, money, type Listing, type Section } from './catalog';
import { browse, dashboard, detail } from './routes';

export function Art({ section, className = 'aspect-video' }: { section: Section; className?: string }) {
  return <div aria-hidden="true" className={`dt-art dt-art-${section} ${className}`} />;
}

export function classifiedSample(item: Listing) {
  const vehicle = item.kind === 'vehicle';
  const details: Record<string, string> = {};
  const year = item.title.match(/^\d{4}/)?.[0];
  const mileage = item.descriptionLine.match(/([\d,]+) mi/)?.[1];
  const beds = item.descriptionLine.match(/(\d+) beds/)?.[1];
  const sqft = item.descriptionLine.match(/([\d,]+) sq ft/)?.[1];
  const acres = item.descriptionLine.match(/([\d.]+) acres/)?.[1];
  if (year) details.year = year;
  if (mileage) details.mileage = mileage.replace(/,/g, '');
  if (beds) details.bedrooms = beds;
  if (sqft) details.sqft = sqft;
  if (acres) details.acreage = acres;
  return {
    id: item.id, title: item.title, kind: vehicle ? 'vehicle' as const : 'property' as const,
    category: vehicle ? 'cars' : acres ? 'acreages' : beds ? 'homes' : 'commercial',
    details, featured_paid: false, featured_until: null, price_cents: Math.round(item.price * 100),
    photos: item.photos || [], city: 'Maple Junction', state: '', business_name: item.business,
    availability: item.stock ? 'available' as const : 'unavailable' as const,
  };
}

function ActivityRail({ title, items, events = false }: { title: string; items: Listing[]; events?: boolean }) {
  if (!items.length) return null;
  const rows: PublicActivity[] = items.map(item => {
    const date = new Date();
    const day = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
      .findIndex(name => item.descriptionLine.startsWith(name));
    if (day >= 0) date.setDate(date.getDate() + (day - date.getDay() + 7) % 7);
    date.setHours(item.descriptionLine.includes('6 PM') ? 18 : item.descriptionLine.includes('10 AM') ? 10 : 9, 0, 0, 0);
    return {
      id: item.id, owner_user_id: item.business, title: item.title, description: item.description,
      city: 'Maple Junction', state: '', zip: '', venue: events ? item.descriptionLine.split(' · ').slice(-1)[0] : item.business,
      starts_at: date.toISOString(), ends_at: new Date(date.getTime() + 7200000).toISOString(),
    };
  });
  return <section className="hm-shop">
    <div className="hm-section-heading"><h2>{title}</h2>
      <Link className="hm-all-link" to={browse(events ? 'events' : 'deals')}>See more {events ? 'events' : 'deals'}</Link>
    </div>
    <BusinessActivityCards rows={rows} events={events} home pathFor={row => detail(row.id)}
      imageFor={(row, className) => <Art section={items.find(item => item.id === row.id)?.art || 'deals'} className={className} />}
      canShare={row => initialCatalog.some(item => item.id === row.id)} />
  </section>;
}

export function DemoHome({ items, featured }: { items: Listing[]; featured: string[] }) {
  const navigate = useNavigate();
  const [showArea, setShowArea] = useState(false);
  const [digitalOnly, setDigitalOnly] = useState(false);
  const products = items.filter(item => digitalOnly ? item.kind === 'digital' : item.kind === 'product' || item.kind === 'digital');
  const businessPages = items.filter(isBusiness);
  const classifications = items.filter(item => item.kind === 'property' || item.kind === 'vehicle').map(classifiedSample);
  return <div className="hm-page"><div className="hm-wrap">
    <HomeShoppingHeader title="Maple Junction · Beezio Marketplace and Directory"
      onSearch={query => navigate(browse('products') + '&' + new URLSearchParams({ q: query }))}
      locationControl={<button className="hm-local-location" type="button" aria-expanded={showArea} aria-controls="demo-area"
        onClick={() => setShowArea(value => !value)}>
        <MapPin size={18} aria-hidden="true" /><span>Maple Junction</span>
        <span className="hm-location-change">{showArea ? 'Close' : 'Change Location'}</span>
      </button>}
      areaEditor={<div id="demo-area" className="bz-panel p-4 text-sm" hidden={!showArea}>
        Maple Junction is the area in this demo. <a className="bz-text-link" href="/?changeLocation=1">Change location on live Beezio</a>
      </div>}
      scopes={<><Link to={browse('stores') + '&type=directory'}>Local</Link>
        <Link to={browse('products')}>Statewide</Link><Link to={browse('products')}>Nationwide</Link></>}
    />
    <TownMarketIntro place="Maple Junction" deals={browse('deals')} directory={browse('stores') + '&type=directory'} />
    <TownCategoryNav pathFor={browse} />
    <ActivityRail title="Today’s Deals" items={items.filter(item => item.kind === 'deal').slice(0, 4)} />
    <ActivityRail title="Community Events" items={items.filter(item => item.kind === 'event').slice(0, 4)} events />
    {(['property', 'vehicle'] as const).map(kind => <ClassifiedRail key={kind} home kind={kind}
      title={kind === 'property' ? 'Featured Real Estate' : 'Featured Vehicles'}
      href={browse(kind === 'property' ? 'homes' : 'vehicles')}
      listings={classifications.filter(item => item.kind === kind).slice(0, 8)}
      cardOptions={item => ({ href: detail(item.id), image: item.photos.length ? undefined : <Art section={kind === 'property' ? 'homes' : 'vehicles'} className="aspect-[16/10] w-full" /> })} />)}
    <FeaturedBusinessCards entries={featured.flatMap(id => businessPages.filter(item => item.id === id).map(item => ({
      id, path: detail(id), name: item.title, caption: kindLabels[item.kind] + ' · Maple Junction',
      image: <Art section={item.art} className="dt-store-photo" />,
    })))} />
    <nav className="hm-shop flex flex-wrap items-center gap-x-5 gap-y-2" aria-label="Business directory and signup">
      <Link to={browse('stores') + '&type=directory'} className="bz-text-link">Business directory</Link>
      <Link to={dashboard('business') + '&start=1'} className="bz-text-link">Start Your Free Business Page</Link>
      <Link to={dashboard('business') + '&start=1'} className="bz-text-link">Open an Online Store</Link>
    </nav>
    <section className="hm-shop" aria-label="Shop local sellers">
      <div className="hm-section-heading"><h2>Shop local sellers</h2></div>
      <nav className="hm-local-categories" aria-label="Local business categories">
        <Link to={browse('restaurants')}>Restaurants</Link>
        <Link to={browse('stores')}>Retail stores</Link>
        <Link to={browse('deals')}>Direct Deals</Link>
        <Link to={browse('deals') + '&type=special'}>Restaurant Specials</Link>
        <Link to={browse('services')}>Book Local Services</Link>
        <Link to="/demo-town/?request=service">Post a mowing or snow request</Link>
      </nav>
    </section>
    <section className="hm-shop">
      <div className="hm-section-heading"><div><h2>Shop near Maple Junction</h2><p>Explore businesses in your area and nearby towns.</p></div>
        <Link to={browse('stores') + '&type=directory'} className="hm-all-link">Browse nearby businesses <ArrowRight size={17} /></Link>
      </div>
      <h3 className="mb-3 mt-6 text-lg font-bold">Local businesses and services</h3>
      <div className="hm-store-grid">{businessPages.filter(item => !featured.includes(item.id)).slice(0, 8).map(item =>
        <Link key={item.id} to={detail(item.id)} className="hm-store-card">
          <Art section={item.art} className="dt-store-photo" />
          <div><h4 className="font-semibold">{item.title}</h4><p>{kindLabels[item.kind]} · Maple Junction</p></div>
        </Link>)}</div>
    </section>
    <section id="shop" className="hm-shop">
      <div className="hm-section-heading"><h2>Shop the nationwide marketplace</h2>
        <Link to={browse('products')} className="hm-all-link">Shop all products <ArrowRight size={17} /></Link>
      </div>
      <div className="hm-categories" role="group" aria-label="Filter homepage products by category">
        <button type="button" aria-pressed={!digitalOnly} onClick={() => setDigitalOnly(false)}>All products</button>
        <button type="button" aria-pressed={digitalOnly} onClick={() => setDigitalOnly(true)}>Digital Products</button>
      </div>
      <div className="hm-product-grid">{products.slice(0, 10).map(item => <HomeProductCard key={item.id} href={detail(item.id)} id={item.id}
        image={<Art section={item.art} className="h-full w-full" />} title={item.title} seller={item.business}
        price={money(item.price)} available={item.stock > 0} />)}</div>
    </section>
  </div></div>;
}
