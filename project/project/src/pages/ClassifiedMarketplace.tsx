import LocalTaggedDeals from '../components/LocalTaggedDeals';
import ShareAndEarn from '../components/ShareAndEarn';
import PoweredByBeezioBadge from '../components/PoweredByBeezioBadge';
import TownMapBusinesses from '../components/TownMapBusinesses';
import { publishedDirectoryMarket } from '../../shared/directoryPilot';
import { usePublicStores } from '../hooks/usePublicStores';
import FollowBusinessButton from '../components/FollowBusinessButton';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  categories, categoryLabel, fieldLabels, listingPath, listingPrice, listingRoot, type Listing, type ListingKind,
} from '../../shared/classifiedListings';
import { isActivityId } from '../../shared/publicBusinessActivity';
import { plainText, SEARCH_ORIGIN } from '../../shared/searchMetadata';
import ActivityShareButton from '../components/ActivityShareButton';
import ListingPhotoGallery from '../components/ListingPhotoGallery';
import { ClassifiedCard } from '../components/ClassifiedListings';
import PublicLayout from '../components/layout/PublicLayout';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { useClassifiedQuery } from '../hooks/useClassifiedQuery';
import { useSearchHead } from '../hooks/useSearchHead';
import { supabase } from '../lib/supabase';
import { readDirectoryLocation, withDirectoryLocation } from '../utils/directoryLocation';
import { classifiedListingEntry } from '../utils/classifiedContinuation';
import { normalizeUsState } from '../utils/locationMatching';
import './classifiedTownTheme.css';

const input = 'w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900';
const button = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 px-4 py-2 font-semibold';
const pageSize = 24;
const marketTitle = (kind: ListingKind) => kind === 'property' ? 'Real Estate Marketplace' : 'Vehicle Marketplace';

export function ClassifiedMarketplace({ kind }: { kind: ListingKind }) {
  const [params, setParams] = useSearchParams();
  const location = readDirectoryLocation(params);
  const { user, hasRole } = useAuth();
  const listingEntry = classifiedListingEntry(kind, location, params.get('category') || '');
  const { stores, loading: storesLoading, error: storesError } = usePublicStores();
  const market = publishedDirectoryMarket(location, import.meta.env.VITE_DIRECTORY_PILOT_MARKETS);
  const business = params.get('business') || '';
  const page = Math.max(0, Math.min(4000, Math.floor(Number(params.get('page')) || 0)));
  const title = marketTitle(kind);
  useSearchHead({ title: title + ' | Beezio', canonical: SEARCH_ORIGIN + listingRoot(kind),
    description: kind === 'property' ? 'Browse homes, farmland, acreages and commercial properties on Beezio.' : 'Browse vehicle inventory from dealerships on Beezio.', content: '' });
  const { listings, loading, failed } = useClassifiedQuery('classified_search', {
    listing_kind: kind, category_filter: params.get('category'), query_text: params.get('q'),
    city_filter: params.get('city'), state_filter: params.get('state'), county_filter: params.get('county'),
    sort_by: params.get('sort') || 'newest', page_offset: page * pageSize, page_size: pageSize + 1,
    business_owner: isActivityId(business) ? business : null,
  });
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = new URLSearchParams();
    if (isActivityId(business)) next.set('business', business);
    for (const key of ['q', 'category', 'city', 'state', 'county', 'sort']) {
      const value = String(form.get(key) || '').trim();
      if (value) next.set(key, key === 'state' ? normalizeUsState(value) || value : value);
    }
    setParams(next);
  }
  const changePage = (next: number) => {
    const searchParams = new URLSearchParams(params);
    if (next) searchParams.set('page', String(next)); else searchParams.delete('page');
    setParams(searchParams);
    window.scrollTo(0, 0);
  };
  return <PublicLayout>
    <div className="space-y-6 beezio-classified-market">
      <nav className="flex flex-wrap gap-4 text-sm font-semibold" aria-label="Listing marketplaces">
        <Link to={withDirectoryLocation("/real-estate", location)} aria-current={kind === 'property' ? 'page' : undefined} className="underline">Real Estate</Link>
        <Link to={withDirectoryLocation("/vehicles", location)} aria-current={kind === 'vehicle' ? 'page' : undefined} className="underline">Vehicles</Link>
        {kind === 'vehicle' && <Link to={withDirectoryLocation("/stores", location)} className="underline">Business Directory</Link>}
        {kind === 'vehicle' && <Link to={withDirectoryLocation("/local-plan?category=vehicles", location)} className="underline">Find local dealerships</Link>}
      </nav>
      <header className="beezio-listing-hero">
        <p className="beezio-listing-eyebrow">BEEZIO · SHOP LOCAL</p>
      <h1 className="text-3xl font-bold sm:text-5xl">{kind === 'property' && location?.city ? `Homes & land in ${location.city}` : kind === 'vehicle' && location?.city ? `Vehicles in ${location.city}` : title}</h1>
      {kind === 'property' && <p className="beezio-listing-summary">Browse homes, land, and other local properties listed on Beezio. Contact the listing representative directly. Standard property listings are free. Contact-only; no Beezio checkout.</p>}
      {kind === 'vehicle' && <p className="beezio-listing-summary">Browse vehicles listed on Beezio. Contact the seller directly to ask about availability or a test drive. No Beezio checkout.</p>}
      <Link className="beezio-listing-primary" to={user && (hasRole('seller') || hasRole('admin')) ? listingEntry : '/signup?' + new URLSearchParams({intent: 'sell', next: listingEntry})}>{kind === 'property' ? 'List a home or rental for free' : 'List a vehicle for free'}</Link>
      {user && !hasRole('seller') && !hasRole('admin') && <p className="text-sm">A seller account is required to list. The next step explains how to sign in or register a free business account.</p>}
      </header>
      {business && <Link className="underline" to={listingRoot(kind)}>Browse all businesses</Link>}
      <form key={kind + params.toString()} onSubmit={search} className="grid grid-cols-2 gap-3 rounded-xl border bg-white p-3 sm:grid-cols-4">
        <label className="col-span-2">Search<input className={input} name="q" defaultValue={params.get('q') || ''} maxLength={150} type="search" /></label>
        <label>Category<select className={input} name="category" defaultValue={params.get('category') || ''}>
          <option value="">All categories</option>
          {Object.entries(categories[kind]).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select></label>
        <label>Sort<select className={input} name="sort" defaultValue={params.get('sort') || 'newest'}>
          <option value="newest">Newest</option><option value="price_low">Price low to high</option><option value="price_high">Price high to low</option>
        </select></label>
        <label>City<input className={input} name="city" defaultValue={params.get('city') || ''} maxLength={100} /></label>
        <label>State<input className={input} name="state" defaultValue={params.get('state') || ''} maxLength={25} placeholder="IA" /></label>
        <label>County<input className={input} name="county" defaultValue={params.get('county') || ''} maxLength={100} /></label>
        <button className={button + ' self-end bg-amber-400'}>Search listings</button>
      </form>
      {kind === 'vehicle' && location?.city && !business && !page && !params.get('q') && !params.get('category') && !params.get('county') &&
        <LocalTaggedDeals location={location} tag="vehicles" stores={stores} />}
      {loading && <p role="status">Loading listings…</p>}
      {failed && <p role="alert">Listings couldn’t be loaded. Refresh to try again.</p>}
      {!loading && !failed && !listings.length && (kind === 'property' && !business && !params.get('q') && !params.get('category') && !params.get('county') ? (
        <section className="space-y-3 rounded-xl border bg-white p-4" aria-labelledby="empty-property-listings">
          <h2 id="empty-property-listings" className="text-xl font-semibold">No properties listed on Beezio{location?.city ? ` in ${location.city}` : ''} yet</h2>
          <p className="text-slate-600">Homes, land, and other properties will appear here once their listings are published on Beezio.</p>
        </section>
      ) : <p>No listings match these filters.</p>)}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {listings.slice(0, pageSize).map(item => <ClassifiedCard key={item.id} item={item} href={withDirectoryLocation(listingPath(kind, item.id), location)} />)}
      </div>
      {(page > 0 || listings.length > pageSize) && <nav className="flex gap-3" aria-label="Listing pages">
        <button className={button} onClick={() => changePage(page - 1)} disabled={!page}>Previous</button>
        <button className={button} onClick={() => changePage(page + 1)} disabled={listings.length <= pageSize || page >= 4000}>Next</button>
      </nav>}
      {kind === 'vehicle' && market && location && !business && !storesLoading && !storesError && <TownMapBusinesses key={market + kind} market={market} stores={stores} city={location.city} state={location.state} category="vehicles" />}
    </div>
  </PublicLayout>;
}

type Engagement = 'view' | 'share' | 'contact' | 'external' | 'test_drive';
function track(id: string, event: Engagement) {
  void fetch(`/.netlify/functions/classified-listing?id=${id}&event=${event}`, { method: 'POST', keepalive: true }).catch(() => {});
}

function ListingContact({ item }: { item: Listing }) {
  const property = item.kind === 'property';
  const subject = encodeURIComponent(item.title + ' on Beezio');
  const contact = item.contact_email ? `mailto:${item.contact_email}?subject=${subject}` : 'tel:' + item.contact_phone;
  const testDrive = item.test_drive_url || (item.contact_email
    ? `mailto:${item.contact_email}?subject=${encodeURIComponent('Test drive request: ' + item.title)}` : 'tel:' + item.contact_phone);
  return <div className="flex flex-wrap gap-2">
    <a href={contact} className={button + ' bg-amber-400'} onClick={() => track(item.id, 'contact')}>{item.private_owner ? 'Contact owner' : property ? 'Contact agent' : 'Contact seller'}</a>
    {item.contact_email && item.contact_phone && <a className={button} href={'tel:' + item.contact_phone} onClick={() => track(item.id, 'contact')}>Call {item.private_owner ? 'owner' : property ? 'agent' : 'dealership'}</a>}
    {!property && <a href={testDrive} className={button} onClick={() => track(item.id, 'test_drive')}>Request a test drive</a>}
    {item.external_url && <a href={item.external_url} className={button} rel="noopener noreferrer" target="_blank" onClick={() => track(item.id, 'external')}>View external listing</a>}
  </div>;
}

function ListingSharing({ item }: { item: Listing }) {
  const path = listingPath(item.kind, item.id);
  const url = encodeURIComponent(SEARCH_ORIGIN + path);
  const title = encodeURIComponent(item.title);
  return <div className="flex flex-wrap items-start gap-2" aria-label="Share listing">
    <ActivityShareButton path={path} title={item.title} onShare={() => track(item.id, 'share')} />
    <a className={button} href={'https://www.facebook.com/sharer/sharer.php?u=' + url} target="_blank" rel="noopener noreferrer" onClick={() => track(item.id, 'share')}>Facebook</a>
    <a className={button} href={'sms:?body=' + url} onClick={() => track(item.id, 'share')}>Text</a>
    <a className={button} href={`mailto:?subject=${title}&body=${url}`} onClick={() => track(item.id, 'share')}>Email</a>
    <ActivityShareButton path={path} title={item.title} copyOnly onShare={() => track(item.id, 'share')} />
  </div>;
}

function ListingReport({ id }: { id: string }) {
  const { user } = useAuth();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const reason = String(new FormData(form).get('reason') || '').trim();
    setBusy(true);
    const { error } = await supabase.rpc('classified_report', { listing_id: id, report_reason: reason });
    setBusy(false);
    setMessage(error ? error.message : 'Report received.');
    if (!error) form.reset();
  }
  return <details>
    <summary className="cursor-pointer text-sm underline">Report this listing</summary>
    {user ? <form className="mt-2 max-w-xl space-y-2" onSubmit={submit}>
      <label>Reason<textarea className={input} name="reason" minLength={5} maxLength={2000} required /></label>
      <button className={button} disabled={busy}>Send report</button><p role="status">{message}</p>
    </form> : <Link className="underline" to={'/auth/login?next=' + encodeURIComponent(window.location.pathname)}>Sign in to send a report</Link>}
  </details>;
}

export function ClassifiedDetail({ kind }: { kind: ListingKind }) {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const location = readDirectoryLocation(params);
  const { listings, loading, failed } = useClassifiedQuery('classified_detail', isActivityId(id) ? { listing_id: id } : null);
  const item = listings.find(row => row.kind === kind);
  const itemId = item?.id;
  useEffect(() => { if (itemId) track(itemId, 'view'); }, [itemId]);
  useSearchHead(item ? {
    title: item.title + ' | Beezio', description: plainText(item.description).slice(0, 300),
    canonical: SEARCH_ORIGIN + listingPath(kind, item.id), content: '', image: item.photos[0],
  } : null);
  const back = <Link className="font-semibold underline" to={withDirectoryLocation(listingRoot(kind), location)}>Browse {kind === 'property' ? 'real estate' : 'vehicles'}</Link>;
  if (!item) return <PublicLayout>{back}<p className="mt-4" role="status">{loading ? 'Loading listing…' : failed ? 'Listing couldn’t be loaded.' : 'This listing is unavailable.'}</p></PublicLayout>;
  return <PublicLayout>
    <article className="space-y-5 beezio-classified-detail">
      {back}
      <header className="space-y-2 beezio-listing-hero">
        <p className="beezio-listing-eyebrow">BEEZIO · SHOP LOCAL</p>
        <p className="text-sm font-semibold text-slate-600">{categoryLabel(kind, item.category)} · {item.availability === 'pending' ? 'Pending' : item.availability === 'sold' ? 'Sold' : 'Available'}</p>
        <h1 className="break-words text-3xl font-bold sm:text-5xl">{item.title}</h1>
        <p className="text-xl font-bold">Asking price · {listingPrice(item.price_cents)}{item.details.price_type === 'Lease' ? ' · Lease' : ''}</p>
        <p>{[item.address, item.city, item.state, item.zip].filter(Boolean).join(', ')}{item.county && ' · ' + item.county}</p>
        <p className="font-semibold">{[item.agent_name, item.business_name].filter(Boolean).join(' · ')}</p>
        {item.featured_paid && item.featured_until && Date.parse(item.featured_until) > Date.now() && <p className="text-sm font-semibold">Sponsored</p>}
      </header>
      <ListingPhotoGallery key={item.id} photos={item.photos} title={item.title} />
      {item.availability !== 'sold' && <>
        <p className="text-sm text-slate-600">{item.private_owner ? 'Contact the owner directly about this listing. There is no Beezio checkout.' : 'Contact the listing representative to arrange the sale. Beezio adds no buyer fees.'}</p>
        <ListingContact item={item} />
      </>}
      <dl className="grid grid-cols-2 gap-3 rounded-xl border bg-white p-4 sm:grid-cols-4">
        {Object.entries(fieldLabels).filter(([key]) => item.details[key]).map(([key, label]) => <div key={key}>
          <dt className="text-sm text-slate-600">{label}</dt><dd className="break-words font-semibold">{item.details[key]}</dd>
        </div>)}
      </dl>
      <p className="whitespace-pre-line break-words">{item.description}</p>
      {!item.private_owner && <Link to={withDirectoryLocation('/store/id/' + item.owner_id, location)} className="font-semibold underline">Visit {item.business_name}</Link>}
      {!item.private_owner && item.availability === 'available' && <div className="rounded-xl border bg-white p-4"><FollowBusinessButton listing={item.id} name={item.business_name} /></div>}
      <ListingSharing item={item} />
      <div className="flex flex-wrap items-start gap-3">
        <ShareAndEarn targetPath={withDirectoryLocation(listingPath(kind, item.id), location)} title={item.title} onShare={() => track(item.id, 'share')} />
        <PoweredByBeezioBadge ownerId={item.owner_id} className="py-3" />
      </div>
      <ListingReport key={item.id} id={item.id} />
    </article>
  </PublicLayout>;
}
