import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight, Bell, Check, MapPin, Search,
} from 'lucide-react';
import BeezioHeader from '../components/BeezioHeader';
import Footer from '../components/Footer';
import PublicLayout from '../components/layout/PublicLayout';
import ListingPhotoGallery from '../components/ListingPhotoGallery';
import HomeProductCard from '../components/HomeProductCard';
import { ClassifiedCard } from '../components/ClassifiedListingCards';
import { Art, DemoHome, classifiedSample } from './DemoHome';
import { Dashboard } from './Dashboard';
import { CopyLink } from './CopyLink';
import { browse, dashboard, dashboardLabels, demoHref, detail, home, views } from './routes';
import { canBuy, catalogSections, isBusiness, kindLabels, money, townName, type Listing, type Section } from './catalog';
import {
  cartLines, cartTotals, demoJob, demoStorageKey, initialBusinessUpdate, initialState, placeDemoOrder,
  readDemo, type Activity, type ActivityKind, type DemoState,
} from './simulation';

const sections = Object.keys(catalogSections) as Section[];
const demoSession = 'beezio:maple-junction-demo:session';
function readDemoRole() {
  try { return views.find(role => role === sessionStorage.getItem(demoSession)); }
  catch { return undefined; }
}

function ListingCard({ item }: { item: Listing }) {
  const isOpen = item.stock > 0 || isBusiness(item) || item.kind === 'update';
  if (item.kind === 'vehicle' || item.kind === 'property') return <ClassifiedCard item={classifiedSample(item)}
    href={detail(item.id)} image={item.photos?.length ? undefined : <Art section={item.art} image={item.image} className="aspect-[16/10] w-full" />} />;
  if (item.kind === 'product' || item.kind === 'digital') return <HomeProductCard href={detail(item.id)} id={item.id}
    image={<Art section={item.art} image={item.image} className="h-full w-full" />} title={item.title}
    seller={item.business} price={money(item.price)} available={isOpen} />;
  return <Link className={isBusiness(item) ? 'hm-store-card' : 'dt-card bz-panel'} to={detail(item.id)}>
    <Art section={item.art} image={item.image} />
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
  return <nav className="hm-local-categories" id="demo-categories" aria-label="Browse town">
    {sections.map(section => <Link key={section} to={browse(section)} aria-current={section === selected ? 'page' : undefined}>
      {catalogSections[section]}
    </Link>)}
  </nav>;
}

function Catalog({ section, items }: { section: Section; items: Listing[] }) {
  const [params] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') || '');
  const [sort, setSort] = useState(params.get('sort') === 'newest' ? 'newest' : 'featured');
  const [filter, setFilter] = useState(params.get('type') || 'all');
  const directory = section === 'stores' && filter === 'directory';
  const matches = items.filter(item => (directory ? isBusiness(item) : item.art === section) &&
    (section !== 'restaurants' || item.kind === 'restaurant') &&
    (filter === 'all' || directory || item.kind === filter) &&
    [item.title, item.business, item.descriptionLine].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  const ordered = sort === 'featured' || sort === 'newest' ? matches : [...matches].sort((a, b) => sort === 'low' ? a.price - b.price : b.price - a.price);
  const title = directory ? 'Maple Junction Business Directory' : catalogSections[section];
  return <div className="hm-page">
    <section className="dt-section">
      <div className="dt-section-title">
        <div><p className="bz-eyebrow">{townName}</p><h1>{title}</h1></div>
        {section === 'services' && <Link className="bz-button bz-button-gold" to={home + '?request=service'}>Post a mowing or snow request</Link>}
      </div>
      <SectionNav selected={section} />
      <div className="dt-filters">
        <label><Search size={18} aria-hidden="true" /><input type="search" aria-label={'Search ' + catalogSections[section]} placeholder={'Search ' + catalogSections[section].toLowerCase()} value={search} onChange={event => setSearch(event.target.value)} /></label>
        {(section === 'vehicles' || section === 'homes') && <select aria-label="Listing type" value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="all">All listings</option>
          <option value={section === 'vehicles' ? 'vehicle' : 'property'}>{section === 'vehicles' ? 'Vehicle inventory' : 'Properties'}</option>
          <option value={section === 'vehicles' ? 'dealer' : 'brokerage'}>{section === 'vehicles' ? 'Dealerships' : 'Brokerages'}</option>
        </select>}
        <select aria-label="Sort listings" value={sort} onChange={event => setSort(event.target.value)}>
          <option value="featured">Featured first</option><option value="newest">New arrivals</option><option value="low">Price low to high</option><option value="high">Price high to low</option>
        </select>
      </div>
      <p className="dt-secondary mb-3" role="status">{ordered.length} {ordered.length === 1 ? 'listing' : 'listings'}</p>
      {ordered.length ? <div className={section === 'products' ? 'hm-product-grid' : 'dt-grid'}>{ordered.map(item => <ListingCard key={item.id} item={item} />)}</div>
        : <p className="bz-panel p-4">No matches. Try a different search.</p>}
    </section>
  </div>;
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
  const displayOnly = item.kind === 'vehicle' || item.kind === 'property';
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
    <section className="dt-detail bz-panel">
      {displayOnly && item.photos?.length ? <ListingPhotoGallery photos={item.photos} title={item.title} /> : <Art section={item.art} image={item.image} />}
      <div className="dt-detail-body">
        <p className="dt-location">{kindLabels[item.kind]} · {townName}</p>
        <h1>{item.title}</h1><p className="dt-secondary">{item.business} · {item.descriptionLine}</p>
        <p>{item.description}</p>
        {item.price > 0 && <p className="dt-big-price">{displayOnly ? 'Asking price · ' : ''}{money(item.price)}</p>}
        {displayOnly && <p className="text-sm text-slate-600">Contact the listing business to arrange the sale. Beezio adds no buyer fees.</p>}
        <div className="dt-actions">
          {canBuy(item) && <button className="bz-button bz-button-gold" disabled={current >= item.stock} onClick={() => {
            setState(previous => ({ ...previous, cart: { ...previous.cart, [item.id]: Math.min(item.stock, (previous.cart[item.id] || 0) + 1) } }));
            announce('Added to the demo cart.');
          }}>{item.stock === 0 ? 'Sold out' : current >= item.stock ? 'All available units in cart' : 'Add to demo cart'}</button>}
          {!canBuy(item) && action && <button className="bz-button bz-button-gold" disabled={item.stock <= 0} onClick={() => setRequesting(!requesting)} aria-expanded={requesting}>{item.stock <= 0 ? "Unavailable" : action[1]}</button>}
          {item.id === 'service-2' && <Link className="bz-button bz-button-outline" to={home + '?request=snow'}>Book with the Booking Agent</Link>}
          <button className="bz-button bz-button-outline" aria-pressed={following} onClick={() => setState(previous => ({
            ...previous, follows: following ? previous.follows.filter(name => name !== item.business) : [...previous.follows, item.business],
          }))}>{following ? 'Following' : 'Follow business'}</button>
          <button className="bz-button bz-button-outline" aria-pressed={saved} onClick={() => setState(previous => ({
            ...previous, saved: saved ? previous.saved.filter(id => id !== item.id) : [...previous.saved, item.id],
          }))}>{saved ? 'Saved' : 'Save listing'}</button>
          {initialState.listings.some(seed => seed.id === item.id) && <CopyLink path={detail(item.id)} label="Share listing" />}
        </div>
        {requesting && <form className="dt-form" onSubmit={request}>
          {item.kind !== 'event' && <label>Preferred date<input name="date" type="date" required /></label>}
          <label>Request notes<textarea name="notes" maxLength={240} placeholder="Use fictional details" /></label>
          <button className="bz-button bz-button-gold">Send request</button>
        </form>}
        <Link className="dt-link" to={dashboard('business', item.business)}>Open {item.business} dashboard <ArrowRight size={16} /></Link>
      </div>
    </section>
    <Rail title={item.kind === 'restaurant' ? 'Menu and specials' : 'More from ' + item.business} items={siblings} />
  </>;
}

function JobRequest({ snowOnly, setState, announce }: {
  snowOnly: boolean; setState: React.Dispatch<React.SetStateAction<DemoState>>; announce: (message: string) => void;
}) {
  const [amount, setAmount] = useState(snowOnly ? '48' : '');
  const [booking, setBooking] = useState<Activity>();
  const offer = Number(amount);
  const validOffer = offer >= 6 && offer <= 1000 && Number.isFinite(offer);
  const tax = Math.round(offer * 7) / 100;
  return <section className="bz-panel p-5 dt-narrow">
    <p className="bz-eyebrow">Beezio Booking Agent</p>
    <h1>{snowOnly ? 'Book snow removal' : 'Post a mowing or snow request'}</h1>
    {snowOnly && <p>Northside Snow &amp; Mow serves Maple Junction driveways, walks, and steps.</p>}
    {!booking ? <form className="dt-form" onSubmit={event => {
      event.preventDefault();
      if (!validOffer) return;
      const form = new FormData(event.currentTarget);
      const location = String(form.get('address')).trim();
      if (!location) return;
      const scope = [location, form.get('scope'), form.get('date'), form.get('window')].filter(Boolean).join(' · ');
      const record = demoJob(newId(), snowOnly ? 'Snow removal' : String(form.get('kind')), offer, scope);
      setState(previous => ({ ...previous, activity: [record, ...previous.activity] }));
      setBooking(record);
      announce('Your request was sent to the provider dashboard.');
    }}>
      {!snowOnly && <label>Job type<select name="kind"><option>Mowing</option><option>Snow removal</option></select></label>}
      <label>Job address<input name="address" required maxLength={100} placeholder="104 Maple Lane" /></label>
      {snowOnly && <label>Areas to clear<select name="scope"><option>Driveway and sidewalk</option><option>Driveway only</option><option>Sidewalk and steps</option></select></label>}
      <label>Preferred date<input name="date" type="date" required /></label>
      <label>Time window<select name="window"><option>Morning, 8 AM–noon</option><option>Afternoon, noon–4 PM</option></select></label>
      <label>Your offer<input name="offer" type="number" min="6" max="1000" step="0.01" required value={amount} onChange={event => setAmount(event.target.value)} /></label>
      {validOffer && <div className="rounded-lg bg-amber-50 p-3 text-sm">
        <p>Provider receives {money(offer - 5)} · Beezio fee {money(5)} · Demo tax {money(tax)}</p>
        <p className="font-semibold">Total if the provider accepts {money(offer + tax)}</p>
      </div>}
      <p className="text-sm text-slate-600">Use an example address. The request and payment simulation stay inside Maple Junction.</p>
      <button className="bz-button bz-button-gold">Send booking request</button>
    </form> : <div className="dt-form">
      <h2>Waiting for provider acceptance</h2>
      <p>{booking.business} received request {booking.id}.</p>
      <Link className="dt-link" to={dashboard('business', booking.business)}>Open {booking.business} dashboard <ArrowRight size={16} /></Link>
      <button type="button" className="bz-button bz-button-outline justify-self-start" onClick={() => setBooking(undefined)}>Start another request</button>
    </div>}
  </section>;
}

function Cart({ state, setState, announce }: { state: DemoState; setState: React.Dispatch<React.SetStateAction<DemoState>>; announce: (message: string) => void }) {
  const totals = cartTotals(state);
  return <section className="bz-panel p-5 dt-narrow">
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
        <button className="bz-button bz-button-gold" onClick={() => {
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
  const navigate = useNavigate();
  const [state, setState] = useState(readDemo);
  const [role, setRole] = useState(readDemoRole);
  const [message, announce] = useState('');
  const view = views.find(value => params.get('dashboard') === value);
  const restricted = params.has('dashboard') && !view;
  const needsLogin = params.has('login') || Boolean(view && role !== view);
  function signIn(account: typeof views[number]) {
    try { sessionStorage.setItem(demoSession, account); } catch { /* Browser may block storage. */ }
    setRole(account);
    if (view !== account) navigate(dashboard(account), { replace: true });
  }
  async function signOut() {
    try { sessionStorage.removeItem(demoSession); } catch { /* Browser may block storage. */ }
    setRole(undefined);
  }
  const resolveHref = (path: string) =>
    path === '/account' && role ? dashboard(role) : demoHref(path);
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

  const isTown = !view && !needsLogin && !restricted && !section && !selected && !params.has('cart') && !params.has('request') && !params.has('listing') && !params.has('info');
  const activePath = isTown ? '/' : view === 'business' && role === view ? '/business' :
    view ? '/account' : params.has('cart') ? '/cart' : section === 'stores' ? '/stores' : section === 'deals' ? '/deals' : '/marketplace';
  let content: ReactNode = <DemoHome items={available} featured={state.featured} />;
  if (restricted) content = <section className="bz-panel p-6">
    <h1>This area isn’t available</h1><Link to={home} className="bz-text-link">Return to Maple Junction</Link>
  </section>;
  else if (needsLogin) content = <section className="bz-panel mx-auto max-w-xl space-y-4 p-6">
    <h1>Sign in to the demo</h1>
    <p>Choose a sample account. You don’t need to enter your Beezio password.</p>
    <div className="flex flex-wrap gap-2">{(view ? [view] : views).map(account =>
      <button className="bz-button bz-button-gold" key={account} onClick={() => signIn(account)}>
        Sign in as {dashboardLabels[account].toLowerCase()}
      </button>)}</div>
    {view && <Link className="bz-text-link" to={home + '?login=1'}>Choose another sample account</Link>}
  </section>;
  else if (view) content = <Dashboard key={view + (params.get('business') || '') + (view === 'business' ? (params.get('tab') || '') + (params.get('start') || '') + (params.get('add') || '') : '')} view={view} selection={params.get('business')} state={state} setState={setState} announce={announce} />;
  else if (params.has('cart')) content = <Cart state={state} setState={setState} announce={announce} />;
  else if (params.has('request')) content = <JobRequest key={params.get('request')} snowOnly={params.get('request') === 'snow'} setState={setState} announce={announce} />;
  else if (selected) content = <ListingDetail key={selected.id} item={selected} items={available} state={state} setState={setState} announce={announce} />;
  else if (params.has('listing')) content = <section className="bz-panel p-5"><h1>Sample listing unavailable</h1><p>Listings added in a dashboard are saved to the browser where they were created.</p><Link className="dt-link" to={home}>Back to Maple Junction</Link></section>;
  else if (section) content = <Catalog key={params.toString()} section={section} items={available} />;
  else if (params.has('info')) content = <section className="bz-panel p-6 space-y-3">
    <h1>Beezio help and policies</h1>
    <p>Sample orders and payouts stay in Maple Junction. For official support, returns and policies, visit Beezio.</p>
    <a href="/" className="bz-text-link">Visit live Beezio <ArrowRight size={16} /></a>
  </section>;

  return <div className={isTown ? "dt-app bz-town-shell" : "dt-app"}>
    <a className="dt-skip" href="#demo-main">Skip to content</a>
    <BeezioHeader count={cartCount} activePath={activePath} resolveHref={resolveHref} signOut={signOut}
      signedIn={Boolean(role)} accountName="Maple Junction sample account"
      hasBusinessAccess={role === 'business' || role === 'affiliate'}
      notification={role === 'shopper' && <Link to={dashboard('shopper') + '&tab=alerts'}
        className="relative rounded-lg p-2 text-slate-700" aria-label={unread ? unread + ' unread demo alerts' : 'Demo alerts'}>
        <Bell size={19} />{unread > 0 && <span className="absolute right-0 top-0 rounded-full bg-white px-1 text-xs">{unread}</span>}
      </Link>} />
    <main id="demo-main" className="dt-main bz-town-main">
      <aside className={isTown && !role ? "dt-demo-strip dt-demo-strip-wide" : "dt-demo-strip"}>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 px-4">
          <span><strong>Maple Junction demo</strong> · Sample data and payments</span>
          {role && <Link to={home + '?login=1'} className="bz-text-link">Switch sample account</Link>}
        </div>
      </aside>
      {isTown ? content : <PublicLayout>{content}</PublicLayout>}
    </main>
    {message && <div role="status" className="dt-toast"><Check size={18} aria-hidden="true" />{message}</div>}
    <Footer resolveHref={demoHref} />
  </div>;
}
