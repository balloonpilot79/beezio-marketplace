import { countyName,countyPath } from '../../shared/granvilleGuide';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchIndexJson, includeExistingIowaTownPages, parseIndexBootstrap, parseIndexStates, parseIndexTowns, siteIndexUrl, type IndexState, type IndexTown } from '../utils/siteIndex';

type Index = { states: IndexState[]; towns?: Map<string, IndexTown[]> };

export default function SiteIndex({ open, resolveHref, statePage }: { open: boolean; resolveHref: (path: string) => string; statePage?: string }) {
  const [index, setIndex] = useState<Index>();
  const [internalState, setSelected] = useState('');
  const selected = statePage ?? internalState;
  const [results, setResults] = useState<{ state: string; towns?: IndexTown[] }>();
  const [indexError, setIndexError] = useState(false);
  const [retry, setRetry] = useState(0);
  const base = import.meta.env.VITE_SUPABASE_URL;

  useEffect(() => {
    if (!open) return;
    const request = new AbortController();
    setIndexError(false);
    void (async () => {
      try {
        const states = parseIndexStates(await fetchIndexJson(siteIndexUrl(base), request.signal));
        const towns = new Map<string, IndexTown[]>();
        if (states.some(state => state.code === 'IA')) {
          try {
            towns.set('IA', parseIndexTowns(await fetchIndexJson(siteIndexUrl(base, 'IA'), request.signal), 'IA'));
          } catch {
            if (request.signal.aborted) return;
            const bootstrap = parseIndexBootstrap(await fetchIndexJson('/site-index-bootstrap.json', request.signal));
            towns.set('IA', bootstrap.towns.get('IA') ?? []);
          }
        }
        if (!request.signal.aborted) setIndex(includeExistingIowaTownPages(states, towns));
      } catch {
        if (request.signal.aborted) return;
        try {
          const fallback = parseIndexBootstrap(await fetchIndexJson('/site-index-bootstrap.json', request.signal));
          if (!request.signal.aborted) setIndex(includeExistingIowaTownPages(fallback.states, fallback.towns));
        } catch {
          if (!request.signal.aborted) setIndexError(true);
        }
      }
    })();
    return () => request.abort();
  }, [open, base, retry]);

  useEffect(() => {
    if (!open || !selected || !index || index.towns?.has(selected)) return;
    const request = new AbortController();
    setResults(undefined);
    void fetchIndexJson(siteIndexUrl(base, selected), request.signal)
      .then(value => parseIndexTowns(value, selected))
      .then(towns => { if (!request.signal.aborted) setResults({ state: selected, towns }); })
      .catch(() => { if (!request.signal.aborted) setResults({ state: selected }); });
    return () => request.abort();
  }, [open, selected, index, base, retry]);

  const state = index?.states.find(item => item.code === selected);
  const towns = index?.towns?.get(selected) ?? (results?.state === selected ? results.towns : undefined);
  return <section id="site-index-panel" aria-labelledby="site-index" hidden={!open}
    className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 sm:px-5">
      {!index && !indexError && <p role="status" className="text-sm">Loading published towns…</p>}
      {indexError && <p className="text-sm">Couldn’t load the Site Index. <button type="button" onClick={() => setRetry(n => n + 1)} className="underline">Try again</button></p>}
      {index && <>
        <p className="mb-3 text-sm">
          {index.states.reduce((total, item) => total + item.count, 0).toLocaleString()} published town pages in {index.states.length} {index.states.length === 1 ? 'state' : 'states'}. Pick a state to see its towns.
        </p>
        <p className="mb-3"><Link className="font-semibold underline" to={resolveHref(countyPath)}>{countyName}, North Carolina · county guide (five communities)</Link></p>
        <div className="flex flex-wrap gap-2" aria-label="States with published towns">
          {statePage !== undefined ? <>
            {selected && <Link className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm font-semibold underline" to="/site-index">All states</Link>}
            {index.states.map(item => <Link key={item.code} to={'/site-index?state=' + item.code}
              aria-current={item.code === selected ? 'page' : undefined}
              className={'min-h-11 rounded-lg border px-3 py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-amber-600 ' +
                (item.code === selected ? 'border-amber-400 bg-amber-100 text-slate-950' : 'border-slate-300 bg-white hover:border-amber-500')}>
              {item.label} ({item.count.toLocaleString()})
            </Link>)}
          </> : index.states.map(item => <button key={item.code} type="button" aria-expanded={item.code === selected}
            aria-controls="site-index-towns" onClick={() => setSelected(code => code === item.code ? '' : item.code)}
            className={'min-h-11 rounded-lg border px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-amber-600 ' +
              (item.code === selected ? 'border-amber-400 bg-amber-100 text-slate-950' : 'border-slate-300 bg-white hover:border-amber-500')}>
            {item.label} ({item.count.toLocaleString()})
          </button>)}
        </div>
        <div id="site-index-towns" hidden={!state} className="mt-4 border-t border-slate-200 pt-3">
          {state && <>
            <h3 className="mb-2 text-sm font-semibold text-slate-900">{state.label} towns</h3>
            {towns ? <ul className="grid max-h-72 grid-cols-1 gap-x-3 overflow-auto sm:grid-cols-2 lg:grid-cols-3">
              {towns.map(town => <li key={town.path}><Link to={resolveHref(town.path)} className="block rounded px-1 py-2 text-sm text-amber-900 underline underline-offset-2 hover:bg-amber-50 focus-visible:outline-2 focus-visible:outline-amber-600">
                {town.name}, {state.code}
              </Link></li>)}
            </ul> : results?.state === selected ? <p className="text-sm">Couldn’t load this state. <button type="button" onClick={() => setRetry(n => n + 1)} className="underline">Try again</button></p>
              : <p role="status" className="text-sm">Loading {state.label} towns…</p>}
          </>}
        </div>
      </>}
  </section>;
}
