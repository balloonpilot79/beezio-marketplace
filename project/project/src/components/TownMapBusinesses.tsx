import MainStreetArt from './MainStreetArt';
import ActivityShareButton from './ActivityShareButton';
import './giveawayDiscovery.css';
import { Link } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import { directoryCategories, type DirectoryCategory, type DirectoryMarket } from '../../shared/directoryPilot';
import type { PublicStore } from '../hooks/usePublicStores';
import { listingPhone, listingWebsite, identitiesInTown, readMapBusinesses, readMapPages,
  removeKnownBusinesses, type MapBusiness, type MapPage } from '../utils/openStreetMapDirectory';
import { matchesTownDirectory } from '../utils/townDirectory';

const pageSize = 12;

export default function TownMapBusinesses({ market, stores, city, state, category, query = '', categoryFilter = '', serviceFilter, announceEmpty = false, preview = false, previewLimit = 4, previewDirectoryPath, onMissing, preloadedPages, claimedStorePaths }: {
  market: DirectoryMarket;
  stores: readonly PublicStore[];
  city: string;
  state: string;
  category?: DirectoryCategory;
  query?: string;
  categoryFilter?: string;
  serviceFilter?: string | null;
  announceEmpty?: boolean;
  preview?: boolean;
  previewLimit?: number;
  previewDirectoryPath?: string;
  onMissing?: (market: DirectoryMarket) => void;
  preloadedPages?: readonly MapPage[];
  claimedStorePaths?: ReadonlyMap<string, string | null>;
}) {
  const [rows, setRows] = useState<{ key: string; businesses: MapBusiness[]; hasMore: boolean }>();
  const [limit, setLimit] = useState(pageSize);
  const [pageCount, setPageCount] = useState(1);
  const [failedKey, setFailedKey] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const terms = query.trim().toLowerCase();
  const categoryTerm = categoryFilter.trim().toLowerCase();
  const searching = Boolean(terms || categoryTerm || serviceFilter);
  const key = [market, category, terms, categoryTerm, serviceFilter].join('|');

  useEffect(() => {
    const base = import.meta.env.VITE_SUPABASE_URL;
    if (!base && !preloadedPages) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void (async () => {
        const allPages = preloadedPages ?? await readMapPages(base, market, controller.signal);
        if (!allPages && !controller.signal.aborted) onMissing?.(market);
        const pages = (allPages || []).filter(page => !category || category === page.category);
        const requested = preview ? pages.filter(page => page.page === 1).slice(0, previewLimit) : searching ? pages : pages.slice(0, pageCount);
        const businesses: MapBusiness[] = [];
        // Bound concurrent static requests on mobile, including full-town searches.
        for (let index = 0; index < requested.length; index += 4) {
          const batch = await Promise.all(requested.slice(index, index + 4)
            .map(page => readMapBusinesses(page, controller.signal)));
          businesses.push(...batch.flat());
        }
        if (!controller.signal.aborted) {
          setRows({ key, businesses, hasMore: requested.length < pages.length });
          setFailedKey(undefined);
        }
      })().catch(() => { if (!controller.signal.aborted) setFailedKey(key); });
    }, searching ? 250 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [attempt, category, key, market, onMissing, pageCount, searching, preview, previewLimit, preloadedPages]);

  const identities = useMemo(() => identitiesInTown(stores, city, state), [stores, city, state]);
  const matching = useMemo(() => removeKnownBusinesses((rows?.key === key ? rows.businesses : []).filter(business => {
    const label = directoryCategories[business.category].toLowerCase();
    const searchable = `${business.name} ${label} ${city} ${state}`.toLowerCase();
    if (categoryTerm && !label.includes(categoryTerm) && !categoryTerm.includes(label)) return false;
    if (serviceFilter && !matchesTownDirectory('services', business.name, serviceFilter)) return false;
    return terms.split(/[\s,]+/).every(term => searchable.includes(term));
  }), identities), [rows, key, categoryTerm, serviceFilter, terms, city, state, identities]);
  const hasMore = rows?.key === key && rows.hasMore;
  const shown = preview ? matching.filter((business, index, all) => all.findIndex(item => item.category === business.category) === index).slice(0, previewLimit) : matching.slice(0, limit);
  const heading = preview ? `Explore businesses in ${city}` : category ? `${directoryCategories[category]} in ${city}` : `Local business directory in ${city}`;
  const directoryLink = (selected?: DirectoryCategory) => '/stores?' + new URLSearchParams({ city, state, scope: 'local', ...(selected ? { directoryCategory: selected } : {}) });

  if (!matching.length && !hasMore && failedKey !== key) {
    return announceEmpty && rows?.key === key
      ? <p className="mt-8 text-slate-600">No businesses match these filters in {city}.</p> : null;
  }
  return (
    <section className="mt-6" aria-label={heading}>
      <h3 className="text-lg font-semibold">{heading}</h3>
      {preview && <Link className="underline text-sm" to={previewDirectoryPath || directoryLink()}>Browse all local businesses</Link>}
      <ul className="main-street-grid mt-3">
        {shown.map(business => {
          const website = listingWebsite(business.website);
          const phone = listingPhone(business.phone);
          const claimedPath = claimedStorePaths?.get(business.id);
          const listingPath = `/directory/${market.slice(-2)}/${market.slice(0, -3)}/${business.id}?` + new URLSearchParams({
            category: business.category, page: String(business.page),
          });
          return <li key={business.id} className="main-street-card">
            <Link to={claimedPath || listingPath}><MainStreetArt category={directoryCategories[business.category]} /><strong className="main-street-copy">{business.name}</strong></Link>
            <div className="px-4 pb-4">
            <p className="mt-1 text-sm text-slate-600"><Link className="underline" to={directoryLink(business.category)}>{directoryCategories[business.category]}</Link> · {city}, {state}</p>
            {business.address?.line1 && <p className="mt-1 text-sm text-slate-600">{business.address.line1}</p>}
            <div className="mt-3 flex flex-wrap gap-4 text-sm">
              {website && <a className="underline" href={website}>Website</a>}
              {phone && <a className="underline" href={`tel:${phone}`}>Call</a>}
              {claimedStorePaths?.has(business.id)
                ? claimedPath ? <Link className="font-semibold underline" to={claimedPath}>Visit business</Link>
                  : <span className="text-slate-600">Claimed on Beezio</span>
                : <Link className="font-semibold underline" aria-label={`Claim this business: ${business.name}`}
                to={listingPath}>Claim This Business Free</Link>}
              <Link className="town-giveaway-button" to={'/giveaways?'+new URLSearchParams({market,listing:business.id,category:business.category,page:String(business.page)})+'#giveaway-entry'}>Share for a chance to win a gift card</Link><ActivityShareButton path={claimedPath || listingPath} title={business.name} />
            </div>
            </div>
          </li>;
        })}
      </ul>
      {failedKey === key ? (
        <button type="button" className="bz-button bz-button-outline mt-3" onClick={() => setAttempt(value => value + 1)}>Retry local listings</button>
      ) : !preview && (matching.length > limit || hasMore) && (
        <button type="button" className="bz-button bz-button-outline mt-3" onClick={() => {
          if (hasMore && matching.length < limit + pageSize) setPageCount(value => value + 1);
          setLimit(value => value + pageSize);
        }}>Show more local businesses</button>
      )}
      <p className="mt-3 text-xs text-slate-600">Directory data © <a className="underline" href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a></p>
    </section>
  );
}
