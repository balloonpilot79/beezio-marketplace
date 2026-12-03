import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight, Bell, CalendarDays, CarFront, Check, Coffee, Home, Leaf, MapPin,
  Package, Search, ShoppingBag, Store, Tag, Wheat,
} from 'lucide-react';
import { Dashboard } from './Dashboard';
import { CopyLink } from './CopyLink';
import { browse, dashboard, dashboardLabels, detail, home, views } from './routes';
import { canBuy, catalogSections, isBusiness, kindLabels, money, type Listing, type Section } from './catalog';
import {
  cartLines, cartTotals, demoJob, demoStorageKey, initialBusinessUpdate, initialState, placeDemoOrder,
  readDemo, type Activity, type ActivityKind, type DemoState,
} from './simulation';

const icons = { restaurants: Coffee, stores: Store, products: Package, vehicles: CarFront, homes: Home, services: Leaf, deals: Tag, events: CalendarDays };
const sections = Object.keys(catalogSections) as Section[];
export function Art({ section, className = '' }: { section: Section; className?: string }) {
  return <div aria-hidden="true" className={'dt-art dt-art-' + section + ' ' + className} />;
}

function Mark() {
  return <span className="dt-mark"><Wheat size={22} aria-hidden="true" /></span>;
}

function ListingCard({ item }: { item: Listing }) {
  const isOpen = item.stock > 0 || isBusiness(item) || item.kind === 'update';
  return <Link className="dt-card" to={detail(item.id)}>
    <Art section={item.art} />
    <div className="dt-card-body">
      <p className="dt-card-meta">{kindLabels[item.kind]}{isBusiness(item) ? '' : ' · ' + item.business}</p>
      <h3>{item.title}</h3>
      <p className="dt-secondary">{item.descriptionLine}</p>
      <span className="dt-card-footer">
        <span>{!isOpen ? 'Unavailable' : item.price > 0 ? money(item.price) : 'View details'}</span>
        <ArrowRight size={16} aria-hidden="true" />
      </span>
    </div>
  </Link>;
}

function Rail({ title, items, to, id }: { title: string; items: Listing[]; to?: string; id?: string }) {
  if (!items.length) return null;
  return <section className="dt-section" id={id}>
    <div className="dt-section-title"><h2>{title}</h2>{to && <Link className="dt-link" to={to}>View all <ArrowRight size={15} /></Link>}</div>
    <div className="dt-grid">{items.map(item => <ListingCard key={item.id} item={item} />)}</div>
  </section>;
}

function SectionNav({ selected }: { selected?: Section }) {
  return <nav className="dt-categories" aria-label="Browse town">
    {sections.map(section => {
      const Icon = icons[section];
      return <Link key={section} to={browse(section)} aria-current={section === selected ? 'page' : undefined}>
        <Icon size={20} aria-hidden="true" /><span>{catalogSections[section]}</span>
      </Link>;
    })}
  </nav>;
}

function Landing({ items, featured }: { items: Listing[]; featured: string[] }) {
  return <>
    <section className="dt-hero">
      <div className="dt-hero-content">
        <p className="dt-location"><MapPin size={16} aria-hidden="true" /> Beezio demonstration town</p>
        <h1>Maple Junction</h1>
        <p>Try a local marketplace from both sides. Shop Main Street, book a service, or switch to a business dashboard and run the counter.</p>
        <div className="dt-actions">
          <Link className="dt-btn dt-primary" to={browse('deals')}>Explore today’s deals <ArrowRight size={18} /></Link>
          <Link className="dt-btn dt-outline" to={dashboard('business')}>Try a dashboard</Link>
        </div>
      </div>
      <img src="/demo-town-media/main-street.webp" alt="Illustration of Maple Junction’s tree-lined Main Street" fetchPriority="high" />
    </section>
    <SectionNav />
    <Rail title="Today’s deals" items={items.filter(item => item.art === 'deals').slice(0, 4)} to={browse('deals')} />
    <Rail title="Featured businesses" items={featured.flatMap(id => items.filter(item => item.id === id))} to={browse('stores')} />
    <Rail title="Around town this week" items={items.filter(item => item.kind === 'event').slice(0, 4)} to={browse('events')} />
    <section className="dt-section dt-banner">
      <div><h2>Need something done?</h2><p>Compare service providers or post your own mowing or snow removal offer.</p></div>
      <Link className="dt-btn dt-outline" to={home + '?request=service'}>Try a job request <ArrowRight size={16} /></Link>
    </section>
  </>;
}

function Catalog({ section, items }: { section: Section; items: Listing[] }) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('featured');
  const [filter, setFilter] = useState('all');
  const matches = items.filter(item => (item.art === section || (section === 'vehicles' && item.kind === 'dealer')) &&
    (section !== 'restaurants' || item.kind === 'restaurant') &&
    (filter === 'all' || item.kind === filter) &&
    [item.title, item.business, item.descriptionLine].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  const ordered = sort === 'featured' ? matches : [...matches].sort((a, b) => sort === 'low' ? a.price - b.price : b.price - a.price);
  return <>
    <SectionNav selected={section} />
    <section className="dt-section">
      <div className="dt-section-title">
        <h1>{catalogSections[section]}</h1>
        {section === 'services' && <Link className="dt-btn dt-primary" to={home + '?request=service'}>Post a mowing or snow request</Link>}
      </div>
      <div className="dt-filters">
        <label><Search size={18} aria-hidden="true" /><input type="search" aria-label={'Search ' + catalogSections[section]} placeholder={'Search ' + catalogSections[section].toLowerCase()} value={search} onChange={event => setSearch(event.target.value)} /></label>
        {(section === 'vehicles' || section === 'homes') && <select aria-label="Listing type" value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="all">All listings</option>
          <option value={section === 'vehicles' ? 'vehicle' : 'property'}>{section === 'vehicles' ? 'Vehicle inventory' : 'Properties'}</option>
          <option value={section === 'vehicles' ? 'dealer' : 'brokerage'}>{section === 'vehicles' ? 'Dealerships' : 'Brokerages'}</option>
        </select>}
        <select aria-label="Sort listings" value={sort} onChange={event => setSort(event.target.value)}>
          <option value="featured">Featured first</option><option value="low">Price low to high</option><option value="high">Price high to low</option>
        </select>
      </div>
      <p className="dt-secondary" role="status">{ordered.length} {ordered.length === 1 ? 'listing' : 'listings'}</p>
      {ordered.length ? <div className="dt-grid">{ordered.map(item => <ListingCard key={item.id} item={item} />)}</div>
        : <p className="dt-panel">No matches. Try a different search.</p>}
    </section>
  </>;
}

const actionLabels: Partial<Record<Listing['kind'], [ActivityKind, string]>> = {
  vehicle: ['drive', 'Request a test drive'], property: ['tour', 'Request a property tour'],
  service: ['booking', 'Book this service'], event: ['rsvp', 'Reserve a spot'],
};

function newId() {
  return 'MJ-' + crypto.randomUUID().slice(0, 8).toUpperCase();
}

function ListingDetail({ item, items, state, setState, announce }: {
  item: Listing; items: Listing[]; state: DemoState; setState: React.Dispatch<React.SetStateAction<DemoState>>;
  announce: (message: string) => void;
}) {
  const [requesting, setRequesting] = useState(false);
  const action = actionLabels[item.kind];
  const following = state.follows.includes(item.business);
  const saved = state.saved.includes(item.id);
  const current = state.cart[item.id] || 0;
  const siblings = items.filter(other => other.business === item.business && other.id !== item.id && !isBusiness(other));

  function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action) return;
    const form = new FormData(event.currentTarget);
    const activity: Activity = {
      id: newId(), listingId: item.id, title: item.title, business: item.business,
      kind: action[0], status: 'New', amount: item.kind === 'service' ? item.price : 0, quantity: 1,
      details: [form.get('date'), form.get('notes')].filter(Boolean).join(' · '),
    };
    setState(previous => {
      if (item.kind !== 'event') return { ...previous, activity: [activity, ...previous.activity] };
      const currentEvent = previous.listings.find(candidate => candidate.id === item.id);
      if (!currentEvent?.stock) return previous;
      return {
        ...previous,
        listings: previous.listings.map(candidate => candidate.id === item.id ? { ...candidate, stock: candidate.stock - 1 } : candidate),
        activity: [activity, ...previous.activity],
      };
    });
    setRequesting(false);
    announce('Demo request sent. Open the business dashboard to respond.');
  }

  return <>
    <p className="dt-back"><Link to={browse(item.art)}>‹ {catalogSections[item.art]}</Link></p>
    <section className="dt-detail dt-panel">
      <Art section={item.art} />
      <div className="dt-detail-body">
        <p className="dt-location">{kindLabels[item.kind]} · Maple Junction</p>
        <h1>{item.title}</h1><p className="dt-secondary">{item.business} · {item.descriptionLine}</p>
        <p>{item.description}</p>
        {item.price > 0 && <p className="dt-big-price">{money(item.price)}</p>}
        <div className="dt-actions">
          {canBuy(item) && <button className="dt-btn dt-primary" disabled={current >= item.stock} onClick={() => {
            setState(previous => ({ ...previous, cart: { ...previous.cart, [item.id]: Math.min(item.stock, (previous.cart[item.id] || 0) + 1) } }));
            announce('Added to the demo cart.');
          }}>{item.stock === 0 ? 'Sold out' : current >= item.stock ? 'All available units in cart' : 'Add to demo cart'}</button>}
          {!canBuy(item) && action && <button className="dt-btn dt-primary" disabled={item.stock <= 0} onClick={() => setRequesting(!requesting)} aria-expanded={requesting}>{item.stock <= 0 ? "Unavailable" : action[1]}</button>}
          <button className="dt-btn dt-outline" aria-pressed={following} onClick={() => setState(previous => ({
            ...previous, follows: following ? previous.follows.filter(name => name !== item.business) : [...previous.follows, item.business],
          }))}>{following ? 'Following' : 'Follow business'}</button>
          <button className="dt-btn dt-outline" aria-pressed={saved} onClick={() => setState(previous => ({
            ...previous, saved: saved ? previous.saved.filter(id => id !== item.id) : [...previous.saved, item.id],
          }))}>{saved ? 'Saved' : 'Save listing'}</button>
          {initialState.listings.some(seed => seed.id === item.id) && <CopyLink path={detail(item.id)} label="Share listing" />}
        </div>
        {requesting && <form className="dt-form" onSubmit={request}>
          {item.kind !== 'event' && <label>Preferred date<input name="date" type="date" required /></label>}
          <label>Sample request notes<textarea name="notes" maxLength={240} placeholder="Use fictional details" /></label>
          <button className="dt-btn dt-primary">Send demo request</button>
        </form>}
        <Link className="dt-link" to={dashboard('business', item.business)}>Open {item.business} dashboard <ArrowRight size={16} /></Link>
      </div>
    </section>
    <Rail title={item.kind === 'restaurant' ? 'Menu and specials' : 'More from ' + item.business} items={siblings} />
  </>;
}

function JobRequest({ setState, announce }: { setState: React.Dispatch<React.SetStateAction<DemoState>>; announce: (message: string) => void }) {
  const [provider, setProvider] = useState('');
  return <section className="dt-panel dt-narrow">
    <h1>Post a mowing or snow request</h1>
    <p>Pick a job and your offer. The demo shows a $5 platform fee and 7% sample tax. Payment is simulated when a provider accepts.</p>
    <form className="dt-form" onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const record = demoJob(newId(), String(form.get('kind')), Number(form.get('offer')), String(form.get('address')).trim());
      setState(previous => ({ ...previous, activity: [record, ...previous.activity] }));
      setProvider(record.business);
      announce('Request posted in the demo town.');
      event.currentTarget.reset();
    }}>
      <label>Job type<select name="kind"><option>Mowing</option><option>Snow removal</option></select></label>
      <label>Sample job location<input name="address" required maxLength={100} placeholder="Example: 104 Maple Lane" /></label>
      <label>Offer amount<input name="offer" type="number" min="6" max="1000" step="0.01" required /></label>
      <button className="dt-btn dt-primary">Post demo job</button>
    </form>
    {provider && <Link className="dt-link" to={dashboard('business', provider)}>Open provider dashboard <ArrowRight size={16} /></Link>}
  </section>;
}

function Cart({ state, setState, announce }: { state: DemoState; setState: React.Dispatch<React.SetStateAction<DemoState>>; announce: (message: string) => void }) {
  const totals = cartTotals(state);
  return <section className="dt-panel dt-narrow">
    <h1>Demo cart</h1>
    {totals.lines.length === 0 ? <><p>Your demo cart is empty.</p><Link className="dt-link" to={browse('products')}>Browse products</Link></>
      : <>
        <ul className="dt-rows">{totals.lines.map(({ item, quantity }) =>
          <li key={item.id}><div><Link to={detail(item.id)}>{item.title}</Link><p>{money(item.price)} × {quantity}</p></div>
            <div className="dt-qty">
              <button aria-label={'Decrease ' + item.title} onClick={() => setState(previous => ({ ...previous, cart: { ...previous.cart, [item.id]: Math.max(0, quantity - 1) } }))}>−</button>
              <span>{quantity}</span>
              <button aria-label={'Increase ' + item.title} disabled={quantity >= item.stock} onClick={() => setState(previous => ({ ...previous, cart: { ...previous.cart, [item.id]: quantity + 1 } }))}>+</button>
            </div>
          </li>
        )}</ul>
        <dl className="dt-totals"><div><dt>Subtotal</dt><dd>{money(totals.subtotal)}</dd></div>
          <div><dt>Sample shipping</dt><dd>{money(totals.shipping)}</dd></div>
          <div><dt>Sample tax</dt><dd>{money(totals.tax)}</dd></div>
          <div><dt>Demo total</dt><dd>{money(totals.total)}</dd></div>
        </dl>
        <button className="dt-btn dt-primary" onClick={() => {
          const id = newId();
          setState(previous => placeDemoOrder(previous, id));
          announce('Test order placed. No payment was collected.');
        }}>Place demo order</button>
      </>}
    {state.activity.some(record => record.kind === 'order') && <p><Link className="dt-link" to={dashboard('shopper')}>View orders and pickup codes <ArrowRight size={16} /></Link></p>}
  </section>;
}

export default function DemoTown() {
  const [params] = useSearchParams();
  const [state, setState] = useState(readDemo);
  const [message, announce] = useState('');
  const view = views.find(value => params.get('dashboard') === value);
  const section = sections.find(value => params.get('browse') === value);
  const selected = state.listings.find(item => item.id === params.get('listing') && item.visible)
    || (params.get('listing') === initialBusinessUpdate.id ? initialBusinessUpdate : undefined);
  const available = state.listings.filter(item => item.visible);
  const unread = state.notifications ? state.notices.filter(notice => !notice.read).length : 0;
  const cartCount = cartLines(state).reduce((total, line) => total + line.quantity, 0);

  useEffect(() => {
    try { localStorage.setItem(demoStorageKey, JSON.stringify(state)); } catch { /* Continue in memory. */ }
  }, [state]);
  const referred = params.get('ref') === 'maple-affiliate';
  useEffect(() => {
    if (referred) setState(previous => previous.referral ? previous : { ...previous, referral: true });
  }, [referred]);
  useEffect(() => {
    announce('');
    window.scrollTo(0, 0);
  }, [params]);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => announce(''), 4500);
    return () => window.clearTimeout(timer);
  }, [message]);

  let content: ReactNode = <Landing items={available} featured={state.featured} />;
  if (view) content = <Dashboard key={view + (params.get('business') || '')} view={view} selection={params.get('business')} state={state} setState={setState} announce={announce} />;
  else if (params.has('cart')) content = <Cart state={state} setState={setState} announce={announce} />;
  else if (params.has('request')) content = <JobRequest setState={setState} announce={announce} />;
  else if (selected) content = <ListingDetail key={selected.id} item={selected} items={available} state={state} setState={setState} announce={announce} />;
  else if (params.has('listing')) content = <section className="dt-panel"><h1>Sample listing unavailable</h1><p>Listings added in a dashboard are saved to the browser where they were created.</p><Link className="dt-link" to={home}>Back to Maple Junction</Link></section>;
  else if (section) content = <Catalog key={section} section={section} items={available} />;

  return <div className="dt-app">
    <a className="dt-skip" href="#demo-main">Skip to content</a>
    <header className="dt-header">
      <div className="dt-header-inner">
        <Link className="dt-brand" to={home}><Mark /><span>Maple Junction<small>Beezio Demo Town</small></span></Link>
        <div className="dt-header-actions">
          <Link to={dashboard('shopper') + '&tab=alerts'} className="dt-icon-link" aria-label={unread ? unread + ' unread demo alerts' : 'Demo alerts'}><Bell size={19} />{unread > 0 && <span>{unread}</span>}</Link>
          <Link to={home + '?cart=1'} className="dt-icon-link" aria-label={'Demo cart, ' + cartCount + ' items'}><ShoppingBag size={19} />{cartCount > 0 && <span>{cartCount}</span>}</Link>
        </div>
      </div>
      <nav className="dt-view-nav" aria-label="Switch demo role">
        <Link to={home} aria-current={!view ? 'page' : undefined}>Town</Link>
        {views.map(role => <Link to={dashboard(role)} key={role} aria-current={view === role ? 'page' : undefined}>{dashboardLabels[role]}</Link>)}
      </nav>
    </header>
    <aside className="dt-demo-strip">Fictional town · sample activity saved in this browser · no real payments</aside>
    <main id="demo-main" className="dt-main">{content}</main>
    {message && <div role="status" className="dt-toast"><Check size={18} aria-hidden="true" />{message}</div>}
    <footer className="dt-footer"><Link to={home}>Maple Junction</Link><a href="/">Return to Beezio</a></footer>
  </div>;
}
