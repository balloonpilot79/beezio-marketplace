import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Search, Store } from 'lucide-react';
import PublicLayout from '../components/layout/PublicLayout';

import { trackBusinessDirectoryEvent } from '../lib/businessDirectoryAnalytics';
import { usePublicStores } from '../hooks/usePublicStores';

const StoresPage: React.FC = () => {
  const { stores, loading, error, retry } = usePublicStores();
  const [query, setQuery] = useState('');
  const visibleStores = useMemo(() => stores.filter(store => {
    const terms = query.toLowerCase().trim().split(/[\s,]+/);
    const directory = store.directory;
    const searchable = [store.name, directory?.category, directory?.city, directory?.state].join(' ').toLowerCase();
    return terms.every(term => searchable.includes(term));
  }), [stores, query]);
  return (
    <PublicLayout>
      <header className="max-w-2xl">
        <p className="bz-eyebrow">Discover Beezio businesses</p>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-5xl">Business Directory</h1>
        <p className="mt-5 leading-7 text-slate-600">Search by business name, category, city, or state. Visit business pages to shop or contact a local provider.</p>
      </header>
      <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <label className="flex w-full max-w-md items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <Search className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
          <input aria-label="Search businesses" placeholder="Name, category, or city" value={query} onChange={event => setQuery(event.target.value)} className="min-w-0 w-full bg-transparent outline-none" />
        </label>
        <Link to="/signup?intent=sell" className="bz-text-link">Start your free business page <ArrowRight className="h-4 w-4" /></Link>
      </div>
      {loading ? <p className="mt-8 text-slate-600" role="status">Loading stores…</p> : error ? (
        <div className="bz-panel mt-8 p-6" role="alert"><p>We couldn’t load the stores right now.</p><button className="bz-button bz-button-gold mt-4" onClick={retry}>Try again</button></div>
      ) : (
        <>
          <p className="mt-6 text-sm text-slate-500">{visibleStores.length} {visibleStores.length === 1 ? 'store' : 'stores'}</p>
          <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {visibleStores.map(store => (
              <article key={store.slug} className="bz-panel overflow-hidden">
                <div className="flex h-56 items-center justify-center bg-[#faf9f5] p-5">
                  {store.image
                    ? <img src={store.image} alt="" loading="lazy" className="h-full w-full object-contain" />
                    : <Store className="h-16 w-16 text-slate-400" aria-hidden="true" />}
                </div>
                <div className="p-6">
                  <h2 className="text-xl font-semibold">{store.name}</h2>
                  {store.directory && (
                    <p className="mt-2 text-sm text-slate-600">
                      {store.directory.category} · {store.directory.city}, {store.directory.state}
                    </p>
                  )}
                  {store.description && <p className="mt-2 line-clamp-3 text-sm text-slate-600">{store.description}</p>}
                  <div className="mt-5 flex flex-wrap gap-4">
                    <Link to={`/store/${encodeURIComponent(store.slug)}`} className="bz-text-link"
                      onClick={() => trackBusinessDirectoryEvent('directory_listing_open', store.slug)}>
                      Visit business <ArrowRight className="h-4 w-4" />
                    </Link>
                    {store.directory?.phone && (
                      <p className="select-all text-sm">
                        {store.directory.phone.slice(-10).replace(/^(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3')}
                      </p>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
          {!visibleStores.length && <p className="mt-8 text-slate-600">{query.trim() ? 'No businesses match your search.' : 'New stores are coming. Browse the marketplace to see available products.'}</p>}
        </>
      )}
    </PublicLayout>
  );
};
export default StoresPage;
