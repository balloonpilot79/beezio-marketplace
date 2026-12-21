import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { stateLabel, siteIndexState } from '../../shared/usStateNames';
import SiteIndex from '../components/SiteIndex';
import PublicLayout from '../components/layout/PublicLayout';

export default function SiteIndexPage() {
  const [params] = useSearchParams();
  const state = siteIndexState(params.get('state'));
  useEffect(() => {
    const previous = document.title;
    document.title = state ? 'Local business directories in ' + stateLabel(state) + ' | Beezio' : 'Browse local business directories by state | Beezio';
    return () => { document.title = previous; };
  }, [state]);
  return <PublicLayout>
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 id="site-index" className="text-3xl font-bold text-slate-950">{state ? 'Local business directories in ' + stateLabel(state) : 'Browse local business directories by state'}</h1>
      <p className="mt-2 text-slate-700">Find published Beezio town pages by state.</p>
      <SiteIndex open resolveHref={path => path} statePage={state} />
      <Link className="mt-4 inline-block font-semibold underline" to="/stores">Browse the business directory</Link>
    </div>
  </PublicLayout>;
}
