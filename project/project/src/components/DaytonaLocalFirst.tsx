import { ArrowUpRight, CalendarDays, CarFront, ChevronRight, Home, ShoppingBag, Tags, Utensils, Wrench, Building2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { localFrontDoorCategoryPath, localFrontDoorScopePath } from '../utils/localFrontDoorRouting';
import type { DirectoryLocation } from '../utils/directoryLocation';
import './daytona-local-first.css';

const picks = [
  { id: 'market', kind: 'Free event', title: 'Wonderland Artisan Market', detail: 'Sat, Dec. 12 · 3–7 p.m. ET', place: 'ONE DAYTONA', source: 'Visitor bureau', href: 'https://www.daytonabeach.com/event/wonderland-holiday-markets/56064/', until: '2026-12-12T19:00:00-05:00', icon: CalendarDays },
  { id: 'dining', kind: 'Dining offer', title: '$25 bonus when you buy $100 in gift cards', detail: 'Through Dec. 31 · Digital gift cards', place: 'Blue Flame · Victory Circle', source: 'Restaurant offer', href: 'https://www.blueflamedaytona.com/event/extra-cheer-with-every-gift/', until: '2027-01-01T00:00:00-05:00', icon: Tags },
  { id: 'parade', kind: 'Free event', title: 'Daytona Beach Christmas Parade', detail: 'Sat, Dec. 12 · Starts at 6 p.m. ET', place: 'Beach Street · Downtown Daytona', source: 'City event details', href: 'https://www.daytonabeach.gov/1025/Christmas-Parade', until: '2026-12-12T18:00:00-05:00', icon: CalendarDays },
  { id: 'reward', kind: 'Dining offer', title: '$10 reward card with $50 in gift cards', detail: 'Buy by Dec. 31 · Reward valid Jan. 1–Mar. 31 with exclusions', place: 'Mai Tai · North Atlantic Avenue', source: 'Restaurant terms', href: 'https://www.maitaibar.com/event/holiday-reward-cards-q4/', until: '2027-01-01T00:00:00-05:00', icon: Tags },
] as const;

const categories = [
  { id: 'restaurants', label: 'Food & restaurants', icon: Utensils },
  { id: 'deals', label: 'Local deals', icon: Tags },
  { id: 'shop', label: 'Shop local', icon: ShoppingBag },
  { id: 'events', label: 'Events', icon: CalendarDays },
  { id: 'services', label: 'Local services', icon: Wrench },
  { id: 'vehicles', label: 'Vehicles', icon: CarFront },
  { id: 'property', label: 'Homes & real estate', icon: Home },
  { id: 'directory', label: 'Business directory', icon: Building2 },
] as const;

export default function DaytonaLocalFirst({ area, directoryPath, query, now }: { area: DirectoryLocation; directoryPath: string; query: string; now: number }) {
  const current = picks.filter(item => Date.parse(item.until) > now);
  const categoryPath = (id: string) => localFrontDoorCategoryPath(id, area, query);
  return <div className="db-pilot">
    {current.length > 0 && <section aria-labelledby="db-picks" className="db-panel">
      <div className="db-intro">
        <div className="db-eyebrow">THE LOCAL GUIDE</div>
        <h2 id="db-picks">Worth a look in Daytona</h2>
        <p>Real deals and things to do, with the details you need before you go.</p>
      </div>
      <div className="db-cards">
        {current.map(({ icon: Icon, ...item }) => <article className={'db-card db-card-' + item.id} key={item.id}>
          <div className="db-badge"><Icon aria-hidden="true" size={15} />{item.kind}</div>
          <h3>{item.title}</h3>
          <p className="db-time">{item.detail}</p>
          <p className="db-place">{item.place}</p>
          <a aria-label={item.source + ': ' + item.title} href={item.href}>
            {item.source}<ArrowUpRight aria-hidden="true" size={15} />
          </a>
        </article>)}
      </div>
    </section>}
    <nav aria-labelledby="db-browse" className="db-categories">
      <h2 id="db-browse">Explore Daytona by category</h2>
      <div>
        {categories.map(({ id, label, icon: Icon }) => {
          const href = id === 'directory' ? directoryPath : categoryPath(id);
          return href && <Link key={id} to={href}><Icon aria-hidden="true" size={19} /><span>{label}</span><ChevronRight aria-hidden="true" size={16} /></Link>;
        })}
      </div>
      <Link className="db-secondary" to={localFrontDoorScopePath('nationwide', area, query)}>Looking outside Daytona? Shop nationwide <ChevronRight aria-hidden="true" size={16} /></Link>
    </nav>
  </div>;
}
